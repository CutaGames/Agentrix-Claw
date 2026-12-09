// O-33 (m154 debt3a): the chat's message list, moved verbatim from AgentChatScreen.tsx: it follows the end while the
// latest message is in view (M-12), loads older messages at the top, and closes the keyboard on drag (C-89 #7).
// The screen keeps the messages, the refs and renderMessage; props carry the screen's names.
import React, { type MutableRefObject, type RefObject } from 'react';
import { Text, TouchableOpacity, StyleSheet, FlatList } from 'react-native';
import { colors } from '../../../theme/colors';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';
import type { Message } from './chatShared';

export function ChatMessageList({
  flatListRef,
  messages,
  renderMessage,
  scrollToBottom,
  listHeightRef,
  isNearBottomRef,
  PAGE_SIZE,
  loadOlderMessages,
  allMessagesRef,
}: {
  flatListRef: RefObject<FlatList>;
  messages: Message[];
  renderMessage: ({ item }: { item: Message }) => React.ReactElement;
  scrollToBottom: (force?: boolean, animated?: boolean) => void;
  listHeightRef: MutableRefObject<number>;
  isNearBottomRef: MutableRefObject<boolean>;
  PAGE_SIZE: number;
  loadOlderMessages: () => void;
  allMessagesRef: MutableRefObject<Message[]>;
}) {
  const { t } = useI18n();
  return (
    <FlatList
      ref={flatListRef}
      data={messages}
      keyExtractor={(m) => m.id}
      renderItem={renderMessage}
      contentContainerStyle={styles.messageList}
      showsVerticalScrollIndicator={false}
      onContentSizeChange={() => scrollToBottom(false, false)}
      // Closing the keyboard makes the list taller, then the tab bar takes its place back after its slide-in and makes
      // it shorter again; a shorter list keeps its offset, which hid the end of the last reply under the input bar.
      onLayout={(event) => {
        const { height } = event.nativeEvent.layout;
        if (height === listHeightRef.current) return;
        listHeightRef.current = height;
        scrollToBottom(false, false);
      }}
      onScroll={(event) => {
        const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
        const distanceFromBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height);
        isNearBottomRef.current = distanceFromBottom < 120;
      }}
      scrollEventThrottle={16}
      initialNumToRender={PAGE_SIZE}
      maxToRenderPerBatch={10}
      updateCellsBatchingPeriod={50}
      windowSize={5}
      removeClippedSubviews
      keyboardShouldPersistTaps="handled"
      // C-89 #7 (iOS): after sending, the keyboard stayed over the tab bar and nothing closed it (iOS has no back key).
      // Dragging the messages closes it.
      keyboardDismissMode="on-drag"
      onStartReached={loadOlderMessages}
      onStartReachedThreshold={0.3}
      ListHeaderComponent={
        allMessagesRef.current.length > messages.length ? (
          <TouchableOpacity onPress={loadOlderMessages} style={{ alignItems: 'center', paddingVertical: 8 }}>
            <Text style={{ color: colors.accent, fontSize: 13 }}>
              {t({ en: 'Load older messages', zh: '加载更早消息' })}
            </Text>
          </TouchableOpacity>
        ) : null
      }
    />
  );
}

const styles = themedStyles(() => StyleSheet.create({
  messageList: { paddingTop: 12, paddingBottom: 8, gap: 4 },
}));
