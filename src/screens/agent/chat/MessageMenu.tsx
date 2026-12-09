// O-33 (m154 debt3a): the long-press menu of a chat message and 深度搜索 (O-34), moved verbatim from AgentChatScreen.tsx.
import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal } from 'react-native';
import { BlurView } from 'expo-blur';
import { colors } from '../../../theme/colors';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';
import { initialSearchQuery } from '../../../services/webSearchHandoff';
import { SearchConsentSheet } from '../../../components/SearchConsentSheet';
import { getCopyableMessageText } from '../chatMessage.utils';
import type { Message } from './chatShared';

// ─── Long-press context menu for messages ──────────────────────────────────
// O-34: the send-to-computer item only copied to this phone's clipboard, the same as 复制 (the server has no
// phone-to-computer clipboard), so it is gone; 复制 stays.
const MessageContextMenu = ({
  visible, onClose, message, onQuote, onExportNote, onDeepSearch, onCopy,
}: {
  visible: boolean; onClose: () => void; message: Message | null;
  onQuote: () => void; onExportNote: () => void; onDeepSearch: () => void;
  onCopy: () => void;
}) => {
  const { t } = useI18n();
  if (!visible || !message) return null;
  const actions = [
    { icon: '📋', label: t({ en: 'Copy', zh: '复制' }), onPress: onCopy },
    { icon: '💬', label: t({ en: 'Quote & Ask', zh: '引用追问' }), onPress: onQuote },
    { icon: '📝', label: t({ en: 'Save as Note', zh: '导出笔记' }), onPress: onExportNote },
    { icon: '🔍', label: t({ en: 'Deep Search', zh: '深度搜索' }), onPress: onDeepSearch },
  ];
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={sf.ctxOverlay} onPress={onClose} activeOpacity={1}>
        <BlurView intensity={30} tint="dark" style={sf.ctxMenuWrap}>
          <View style={sf.ctxMenu}>
            <Text style={sf.ctxPreview} numberOfLines={2}>{message.content?.slice(0, 80)}</Text>
            <View style={sf.ctxDivider} />
            {actions.map((a, i) => (
              <TouchableOpacity key={i} style={sf.ctxItem} onPress={() => { a.onPress(); onClose(); }}>
                <Text style={sf.ctxIcon}>{a.icon}</Text>
                <Text style={sf.ctxLabel}>{a.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </BlurView>
      </TouchableOpacity>
    </Modal>
  );
};

/**
 * The long-press menu of one message, and 深度搜索's consent sheet that its 🔍 item opens. Same elements, in the same
 * place, as when both sat in MessageBubble: the menu, then the sheet while there is a draft.
 */
export const MessageMenu = ({
  visible, onClose, message, onCopy, onQuote, onExportNote,
}: {
  visible: boolean; onClose: () => void; message: Message;
  onCopy: () => void; onQuote: () => void; onExportNote: () => void;
}) => {
  const [searchDraft, setSearchDraft] = useState<string | null>(null);
  return (
    <>
      <MessageContextMenu
        visible={visible}
        onClose={onClose}
        message={message}
        onCopy={onCopy}
        onQuote={onQuote}
        onExportNote={onExportNote}
        onDeepSearch={() => {
          // O-34: nothing goes to a search engine until the person has seen the words and agreed (SearchConsentSheet).
          const q = initialSearchQuery(getCopyableMessageText(message) || message.content);
          if (q) setSearchDraft(q);
        }}
      />
      {searchDraft !== null ? <SearchConsentSheet initialQuery={searchDraft} onClose={() => setSearchDraft(null)} /> : null}
    </>
  );
};

const sf = themedStyles(() => StyleSheet.create({
  // ── Context menu ──
  ctxOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  ctxMenuWrap: {
    borderRadius: 16,
    overflow: 'hidden',
    width: 260,
  },
  ctxMenu: {
    padding: 12,
  },
  ctxPreview: {
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 8,
    lineHeight: 16,
  },
  ctxDivider: {
    height: 1,
    backgroundColor: colors.border,
    marginBottom: 4,
  },
  ctxItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    gap: 10,
  },
  ctxIcon: {
    fontSize: 18,
  },
  ctxLabel: {
    fontSize: 14,
    color: colors.textPrimary,
  },
}));
