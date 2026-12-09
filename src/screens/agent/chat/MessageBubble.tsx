// O-33 (m154 debt3a): one message in the chat list, moved verbatim from AgentChatScreen.tsx: the bubble with its
// thought ribbon, inline audio player, attachments and generated media, the swipe actions and the long-press menu.
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, Image, ActivityIndicator, Alert, ScrollView, Linking, Animated,
} from 'react-native';
import { Swipeable } from 'react-native-gesture-handler';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { colors } from '../../../theme/colors';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';
import { DeviceBridgingService } from '../../../services/deviceBridging.service';
import {
  extractUrlsFromMessage,
  getCopyableMessageText,
  buildDisplayMessageText,
  readablePlanText,
  CHAT_STILL_WAITING_AFTER_MS,
  CHAT_STILL_WAITING_TEXT,
} from '../chatMessage.utils';
import { runImpactHaptic, runSelectionHaptic, type Message } from './chatShared';
import { formatAttachmentSize } from './chatAttachments';
import { MessageMenu } from './MessageMenu';

// expo-av: graceful degrade if missing
let Audio: any = null;
try { Audio = require('expo-av').Audio; } catch (_) {}

// Inline audio player for audio URLs in messages
const InlineAudioPlayer = ({ uri }: { uri: string }) => {
  const { t } = useI18n();
  const [playing, setPlaying] = useState(false);
  const soundRef = useRef<any>(null);

  const togglePlay = useCallback(async () => {
    if (!Audio) {
      Alert.alert(t({ en: 'Audio Unavailable', zh: '音频不可用' }));
      return;
    }
    try {
      if (playing && soundRef.current) {
        await soundRef.current.stopAsync();
        await soundRef.current.unloadAsync();
        soundRef.current = null;
        setPlaying(false);
        return;
      }
      const { sound } = await Audio.Sound.createAsync({ uri }, { shouldPlay: true });
      soundRef.current = sound;
      setPlaying(true);
      sound.setOnPlaybackStatusUpdate((status: any) => {
        if (status.didJustFinish) {
          sound.unloadAsync();
          soundRef.current = null;
          setPlaying(false);
        }
      });
    } catch (e: any) {
      setPlaying(false);
      Alert.alert(t({ en: 'Playback Error', zh: '播放错误' }), e?.message || '');
    }
  }, [playing, uri, t]);

  useEffect(() => {
    return () => {
      soundRef.current?.unloadAsync().catch(() => {});
    };
  }, []);

  return (
    <TouchableOpacity style={styles.audioPlayerCard} onPress={togglePlay} activeOpacity={0.7}>
      <Text style={styles.audioPlayerIcon}>{playing ? '⏹️' : '▶️'}</Text>
      <View style={styles.audioPlayerMeta}>
        <Text style={styles.audioPlayerLabel}>{playing ? t({ en: 'Playing...', zh: '播放中…' }) : t({ en: 'Audio message', zh: '音频消息' })}</Text>
        <Text style={styles.audioPlayerUrl} numberOfLines={1}>{uri}</Text>
      </View>
    </TouchableOpacity>
  );
};

// ─── Thought Ribbon (animated light strip for thinking chain) ───────────────
const ThoughtRibbon = ({ thoughts, streaming }: { thoughts: string[]; streaming?: boolean }) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  const shimmerAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (streaming) {
      const loop = Animated.loop(
        Animated.timing(shimmerAnim, { toValue: 1, duration: 2000, useNativeDriver: true }),
      );
      loop.start();
      return () => loop.stop();
    }
  }, [streaming, shimmerAnim]);

  const shimmerTranslate = shimmerAnim.interpolate({
    inputRange: [0, 1],
    outputRange: [-200, 200],
  });

  return (
    <View style={sf.ribbonWrap}>
      <TouchableOpacity
        style={sf.ribbonHeader}
        onPress={() => setExpanded(!expanded)}
        activeOpacity={0.7}
      >
        <View style={sf.ribbonHeaderLeft}>
          {streaming ? (
            <View style={sf.ribbonShimmerWrap}>
              <Animated.View style={[sf.ribbonShimmer, { transform: [{ translateX: shimmerTranslate }] }]} />
              <ActivityIndicator size="small" color={colors.accent} style={{ transform: [{ scale: 0.55 }] }} />
            </View>
          ) : (
            <Text style={sf.ribbonDoneIcon}>⚡</Text>
          )}
          <Text style={sf.ribbonTitle} numberOfLines={1}>
            {streaming
              ? (thoughts[thoughts.length - 1]?.replace('[Tool Call]', '').trim().slice(0, 40) || t({ en: 'Processing…', zh: '处理中…' }))
              : t({ en: `${thoughts.length} steps`, zh: `${thoughts.length} 步` })}
          </Text>
        </View>
        <Text style={sf.ribbonChevron}>{expanded ? '▾' : '›'}</Text>
      </TouchableOpacity>

      {expanded && (
        <ScrollView style={sf.ribbonBody} nestedScrollEnabled showsVerticalScrollIndicator={false}>
          {thoughts.map((thought, idx) => {
            const isTool = thought.includes('[Tool Call]') || thought.includes('Using skill:') || thought.includes('Searching');
            const isError = thought.includes('Error') || thought.includes('Failed');
            return (
              <View key={idx} style={sf.ribbonStep}>
                <View style={[sf.ribbonStepDot, isTool && { backgroundColor: colors.primary }, isError && { backgroundColor: colors.error }]} />
                <Text style={[sf.ribbonStepText, isError && { color: colors.error }]}>
                  {thought.replace('[Tool Call]', '').trim()}
                </Text>
              </View>
            );
          })}
        </ScrollView>
      )}
    </View>
  );
};

// ─── MessageBubble — Spatial Flow borderless design with swipe actions ──────
export const MessageBubble = React.memo(({ 
  item,
  onSpeak,
  onStopSpeaking,
  speakingMessageId,
  onPreviewImage,
  onQuoteMessage,
  onExportNote,
}: {
  item: Message;
  onSpeak: (message: Message) => void;
  onStopSpeaking: () => void;
  speakingMessageId: string | null;
  onPreviewImage: (uri: string) => void;
  onQuoteMessage?: (msg: Message) => void;
  onExportNote?: (msg: Message) => void;
}) => {
  const { t, language } = useI18n();
  const isUser = item.role === 'user';
  const hasThoughts = item.thoughts && item.thoughts.length > 0;
  // QA-3 ②: a finished answer that is a Plan-mode plan reads as a list, not raw JSON.
  const shownContent = isUser || item.streaming ? item.content : readablePlanText(item.content || '', language);
  // QA-24: an answer with nothing in it yet says so after a while, instead of 「...」 for as long as it takes.
  const waitingForFirstWord = !isUser && !!item.streaming && !item.content;
  const [waitingLong, setWaitingLong] = useState(false);
  useEffect(() => {
    if (!waitingForFirstWord) {
      setWaitingLong(false);
      return undefined;
    }
    const left = CHAT_STILL_WAITING_AFTER_MS - (Date.now() - item.createdAt);
    if (left <= 0) {
      setWaitingLong(true);
      return undefined;
    }
    const timer = setTimeout(() => setWaitingLong(true), left);
    return () => clearTimeout(timer);
  }, [waitingForFirstWord, item.createdAt]);
  const bubbleText = buildDisplayMessageText(shownContent) || (item.streaming ? (waitingLong ? t(CHAT_STILL_WAITING_TEXT) : '...') : '');
  const { imageUrls, audioUrls, videoUrls, fileUrls } = extractUrlsFromMessage(item.content || '');
  const canSpeak = !isUser && !!bubbleText && !item.streaming && !item.error;
  const isThisMessageSpeaking = speakingMessageId === item.id;
  const [ctxVisible, setCtxVisible] = useState(false);
  const swipeableRef = useRef<Swipeable>(null);

  const handleCopy = useCallback(async () => {
    const text = getCopyableMessageText(item);
    if (!text) return;
    await DeviceBridgingService.writeClipboard(text);
    void runSelectionHaptic();
    Alert.alert(t({ en: 'Copied', zh: '已复制' }), t({ en: 'Message copied to clipboard.', zh: '消息已复制到剪贴板。' }));
  }, [item, t]);

  const openExternalUrl = useCallback(async (url: string) => {
    try { await Linking.openURL(url); } catch { Alert.alert(t({ en: 'Open Failed', zh: '打开失败' }), url); }
  }, [t]);

  const handleLongPress = useCallback(() => {
    void runImpactHaptic(Haptics.ImpactFeedbackStyle.Medium);
    setCtxVisible(true);
  }, []);

  // Swipe left → Quote & Ask
  const renderLeftActions = useCallback(() => (
    <View style={sf.swipeAction}>
      <Text style={sf.swipeActionIcon}>💬</Text>
      <Text style={sf.swipeActionLabel}>{t({ en: 'Quote', zh: '引用' })}</Text>
    </View>
  ), [t]);

  // Swipe right → Export as note
  const renderRightActions = useCallback(() => (
    <View style={[sf.swipeAction, sf.swipeActionRight]}>
      <Text style={sf.swipeActionIcon}>📝</Text>
      <Text style={sf.swipeActionLabel}>{t({ en: 'Note', zh: '笔记' })}</Text>
    </View>
  ), [t]);

  const handleSwipeLeft = useCallback(() => {
    onQuoteMessage?.(item);
    swipeableRef.current?.close();
  }, [item, onQuoteMessage]);

  const handleSwipeRight = useCallback(() => {
    onExportNote?.(item);
    swipeableRef.current?.close();
  }, [item, onExportNote]);

  const messageContent = (
    <TouchableOpacity
      activeOpacity={0.9}
      onLongPress={handleLongPress}
      delayLongPress={400}
      style={[sf.msgContainer, isUser ? sf.msgContainerUser : sf.msgContainerBot]}
    >
      {/* AI avatar */}
      {!isUser && (
        <View style={sf.botAvatarCol}>
          <LinearGradient
            colors={['#6C5CE7', '#a78bfa']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={sf.avatarGradient}
          >
            <Text style={sf.avatarText}>AX</Text>
          </LinearGradient>
        </View>
      )}

      <View style={{ flex: 1, maxWidth: '100%' }}>
        {/* Thought Ribbon — replaces static thought chain */}
        {!isUser && hasThoughts && (
          <ThoughtRibbon thoughts={item.thoughts!} streaming={item.streaming} />
        )}

        {/* Main message body — borderless */}
        {(bubbleText || item.streaming) && (
          <View
            testID={`chat-message-${item.role}`}
            accessibilityLabel={`chat-message-${item.role}`}
            style={[
              sf.msgBody,
              isUser ? sf.msgBodyUser : sf.msgBodyBot,
              item.error && sf.msgBodyError,
            ]}
          >
            {/* Subtle gradient background for bot messages */}
            {!isUser && !item.error && (
              <LinearGradient
                colors={['rgba(108,92,231,0.06)', 'rgba(0,212,255,0.03)', 'transparent']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[StyleSheet.absoluteFill, { borderRadius: 16 }]}
              />
            )}

            <Text
              testID={`chat-message-text-${item.role}`}
              accessibilityLabel={`chat-message-text-${item.role}`}
              style={[
                sf.msgText,
                isUser && sf.msgTextUser,
                item.streaming && !item.content && { opacity: 0.6 },
              ]}
              selectable
            >
              {bubbleText}
            </Text>
            {item.streaming && (
              <ActivityIndicator size="small" color={colors.accent} style={{ alignSelf: 'flex-start', marginTop: 4 }} />
            )}

            {/* Inline actions row */}
            {!item.streaming && (canSpeak || !!getCopyableMessageText(item)) && (
              <View style={sf.msgActions}>
                {canSpeak && (
                  <TouchableOpacity style={sf.actionChip} onPress={() => (isThisMessageSpeaking ? onStopSpeaking() : onSpeak(item))}>
                    <Text style={sf.actionChipText}>
                      {isThisMessageSpeaking ? t({ en: '⏹ Stop', zh: '⏹ 停止' }) : t({ en: '▶ Play', zh: '▶ 播放' })}
                    </Text>
                  </TouchableOpacity>
                )}
                {!!getCopyableMessageText(item) && (
                  <TouchableOpacity style={sf.actionChip} onPress={handleCopy}>
                    <Text style={sf.actionChipText}>{t({ en: 'Copy', zh: '复制' })}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </View>
        )}

        {/* Attachments, images, audio, files — same structure, updated styles */}
        {!!item.attachments?.length && (
          <View style={sf.mediaList}>
            {item.attachments.map((attachment) => (
              <TouchableOpacity
                key={`${item.id}-${attachment.fileName}`}
                style={sf.mediaCard}
                activeOpacity={0.8}
                onPress={() => {
                  const attachmentUri = attachment.localUri || attachment.publicUrl;
                  if (!attachmentUri) return;
                  if (attachment.isImage) {
                    onPreviewImage(attachmentUri);
                    return;
                  }
                  openExternalUrl(attachmentUri);
                }}
              >
                {attachment.isImage ? (
                  <Image source={{ uri: attachment.localUri || attachment.publicUrl }} style={sf.mediaThumb} resizeMode="cover" />
                ) : attachment.isVideo ? (
                  <View style={sf.mediaFileIcon}><Text style={{ fontSize: 20 }}>🎬</Text></View>
                ) : attachment.isAudio ? (
                  <View style={sf.mediaFileIcon}><Text style={{ fontSize: 20 }}>🎵</Text></View>
                ) : (
                  <View style={sf.mediaFileIcon}><Text style={{ fontSize: 20 }}>📎</Text></View>
                )}
                <View style={sf.mediaMeta}>
                  <Text style={sf.mediaName} numberOfLines={1}>{attachment.originalName}</Text>
                  <Text style={sf.mediaSub} numberOfLines={1}>{attachment.mimetype} · {formatAttachmentSize(attachment.size)}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {!!imageUrls.length && (
          <View style={sf.mediaList}>
            {imageUrls.map((url) => (
              <TouchableOpacity key={`${item.id}-${url}`} style={sf.mediaCard} activeOpacity={0.8} onPress={() => onPreviewImage(url)}>
                <Image source={{ uri: url }} style={sf.mediaThumb} resizeMode="cover" />
                <View style={sf.mediaMeta}>
                  <Text style={sf.mediaName} numberOfLines={1}>{t({ en: 'Generated image', zh: '生成图片' })}</Text>
                  <Text style={sf.mediaSub} numberOfLines={1}>{url}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {!!audioUrls.length && (
          <View style={sf.mediaList}>
            {audioUrls.map((url) => (
              <InlineAudioPlayer key={`${item.id}-audio-${url}`} uri={url} />
            ))}
          </View>
        )}
        {!!videoUrls.length && (
          <View style={sf.mediaList}>
            {videoUrls.map((url) => (
              <TouchableOpacity key={`${item.id}-video-${url}`} style={sf.mediaCard} activeOpacity={0.8} onPress={() => openExternalUrl(url)}>
                <View style={sf.mediaFileIcon}><Text style={{ fontSize: 20 }}>🎬</Text></View>
                <View style={sf.mediaMeta}>
                  <Text style={sf.mediaName} numberOfLines={1}>{t({ en: 'Generated video', zh: '生成视频' })}</Text>
                  <Text style={sf.mediaSub} numberOfLines={1}>{url}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
        {!!fileUrls.length && (
          <View style={sf.mediaList}>
            {fileUrls.map((url) => (
              <TouchableOpacity key={`${item.id}-${url}`} style={sf.mediaCard} activeOpacity={0.8} onPress={() => openExternalUrl(url)}>
                <View style={sf.mediaFileIcon}><Text style={{ fontSize: 20 }}>📎</Text></View>
                <View style={sf.mediaMeta}>
                  <Text style={sf.mediaName} numberOfLines={1}>{t({ en: 'Generated file', zh: '生成文件' })}</Text>
                  <Text style={sf.mediaSub} numberOfLines={1}>{url}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      {/* Context menu (and 深度搜索's consent sheet, chat/MessageMenu.tsx) */}
      <MessageMenu
        visible={ctxVisible}
        onClose={() => setCtxVisible(false)}
        message={item}
        onCopy={handleCopy}
        onQuote={() => onQuoteMessage?.(item)}
        onExportNote={() => onExportNote?.(item)}
      />
    </TouchableOpacity>
  );

  return (
    <Swipeable
      ref={swipeableRef}
      renderLeftActions={renderLeftActions}
      renderRightActions={renderRightActions}
      onSwipeableOpen={(direction) => {
        if (direction === 'left') handleSwipeLeft();
        else handleSwipeRight();
      }}
      overshootLeft={false}
      overshootRight={false}
      friction={2}
    >
      {messageContent}
    </Swipeable>
  );
}, (prev, next) => (
  prev.item.id === next.item.id &&
  prev.item.content === next.item.content &&
  prev.item.streaming === next.item.streaming &&
  prev.item.error === next.item.error &&
  prev.item.thoughts === next.item.thoughts &&
  prev.item.attachments === next.item.attachments &&
  prev.speakingMessageId === next.speakingMessageId &&
  prev.onSpeak === next.onSpeak &&
  prev.onStopSpeaking === next.onStopSpeaking &&
  prev.onPreviewImage === next.onPreviewImage &&
  prev.onQuoteMessage === next.onQuoteMessage &&
  prev.onExportNote === next.onExportNote
));

// ─── Spatial Flow Styles (the message parts) ────────────────────────────────
const sf = themedStyles(() => StyleSheet.create({
  // ── Message layout (borderless) ──
  msgContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 6,
    gap: 10,
  },
  msgContainerUser: {
    flexDirection: 'row-reverse',
    paddingLeft: 48,
  },
  msgContainerBot: {
    paddingRight: 32,
  },
  botAvatarCol: {
    marginTop: 2,
  },
  avatarGradient: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#fff',
  },

  // ── Message body (borderless, subtle bg) ──
  msgBody: {
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  msgBodyUser: {
    backgroundColor: colors.primary + '20',
    borderBottomRightRadius: 4,
  },
  msgBodyBot: {
    backgroundColor: 'transparent',
  },
  msgBodyError: {
    backgroundColor: colors.error + '12',
    borderLeftWidth: 2,
    borderLeftColor: colors.error,
  },
  msgText: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.textPrimary,
  },
  msgTextUser: {
    color: colors.textPrimary,
  },
  msgActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
    opacity: 0.7,
  },
  actionChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: colors.bgCard,
  },
  actionChipText: {
    fontSize: 11,
    color: colors.textSecondary,
  },

  // ── Thought Ribbon ──
  ribbonWrap: {
    marginBottom: 6,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.accent + '08',
    borderLeftWidth: 2,
    borderLeftColor: colors.accent + '40',
  },
  ribbonHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  ribbonHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  ribbonShimmerWrap: {
    width: 18,
    height: 18,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ribbonShimmer: {
    position: 'absolute',
    width: 60,
    height: 18,
    backgroundColor: colors.accent + '20',
    borderRadius: 9,
  },
  ribbonDoneIcon: {
    fontSize: 12,
    color: colors.accent,
  },
  ribbonTitle: {
    fontSize: 12,
    color: colors.textSecondary,
    flex: 1,
  },
  ribbonChevron: {
    fontSize: 12,
    color: colors.textMuted,
    marginLeft: 4,
  },
  ribbonBody: {
    maxHeight: 160,
    paddingHorizontal: 10,
    paddingBottom: 8,
  },
  ribbonStep: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingVertical: 3,
  },
  ribbonStepDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
    marginTop: 6,
  },
  ribbonStepText: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.textSecondary,
    flex: 1,
  },

  // ── Swipe actions ──
  swipeAction: {
    width: 72,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.primary + '20',
    borderRadius: 12,
    marginVertical: 4,
    marginHorizontal: 4,
  },
  swipeActionRight: {
    backgroundColor: colors.accent + '18',
  },
  swipeActionIcon: {
    fontSize: 20,
    marginBottom: 2,
  },
  swipeActionLabel: {
    fontSize: 10,
    color: colors.textSecondary,
  },

  // ── Media attachments (updated) ──
  mediaList: {
    gap: 8,
    marginTop: 8,
  },
  mediaCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCard,
    borderRadius: 12,
    padding: 8,
    gap: 10,
  },
  mediaThumb: {
    width: 48,
    height: 48,
    borderRadius: 8,
  },
  mediaFileIcon: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: colors.bgSecondary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaMeta: {
    flex: 1,
  },
  mediaName: {
    fontSize: 13,
    color: colors.textPrimary,
    fontWeight: '500',
  },
  mediaSub: {
    fontSize: 11,
    color: colors.textMuted,
    marginTop: 2,
  },
}));

const styles = themedStyles(() => StyleSheet.create({
  audioPlayerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 10,
    borderRadius: 12,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: colors.border,
  },
  audioPlayerIcon: { fontSize: 28 },
  audioPlayerMeta: { flex: 1, minWidth: 0 },
  audioPlayerLabel: { color: colors.textPrimary, fontSize: 13, fontWeight: '600' },
  audioPlayerUrl: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
}));
