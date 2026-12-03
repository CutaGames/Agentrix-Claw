/**
 * C-120 (A5-49): a text reply on its way can be stopped from the input bar, like the voice reply; the stopped bubble says
 * 「已停止回复。」, not the voice wording.
 */
import * as fs from 'fs';
import * as path from 'path';

const source = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens/agent/AgentChatScreen.tsx'), 'utf8');

describe('the stop button for a text reply', () => {
  it('replaces the send / mic area while a text reply is on its way, and stops it with the text wording', () => {
    expect(source).toMatch(/\{sending && !uploadingAttachment && !voiceMode \? \(\s*<TouchableOpacity\s*testID="chat-stop-button"/);
    expect(source).toContain("accessibilityLabel={t({ en: 'Stop the reply', zh: '停止回复' })}");
    expect(source).toContain("onPress={() => stopCurrentResponse(true, { en: 'Reply stopped.', zh: '已停止回复。' })}");
    // The stop button comes before the send button in the same chain, so it wins while sending.
    expect(source.indexOf('testID="chat-stop-button"')).toBeLessThan(source.indexOf('testID="chat-send-button"'));
  });

  it('the voice wording stays the default for the voice paths', () => {
    expect(source).toContain('const stopCurrentResponse = useCallback((showInterruptedHint = false, stoppedWords?: { en: string; zh: string }) => {');
    expect(source).toContain("t(stoppedWords ?? { en: 'Reply stopped. You can continue speaking.', zh: '当前回复已停止，你可以继续说话。' })");
  });
});
