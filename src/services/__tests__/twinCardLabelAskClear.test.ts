/**
 * Two small items on the one-tap twin. Once the card was public, the twin home's entries to it still said 公开名片 (the act
 * of publishing); they now say 你的名片, as the card page does. And 私下问它一句 kept the question in the box after an
 * answer, where the Web empties it (C-20).
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('the twin home names the card by its state', () => {
  const home = read('src/screens/four-zone/TwinHomeScreen.tsx');
  const at = (id: string) => home.slice(home.indexOf(`testID="${id}"`) - 450, home.indexOf(`testID="${id}"`) + 450);

  it('says 你的名片 once it is published and 公开名片 before', () => {
    expect(home).toContain(
      "const everyoneCardLabel = everyoneTwin?.publicCard.state === 'published' ? t({ en: 'Your card', zh: '你的名片' }) : t({ en: 'Public card', zh: '公开名片' });",
    );
  });

  it('uses that name on the bottom button and on the row under the start card', () => {
    expect(at('twin-home-open-web')).toContain('? everyoneCardLabel');
    const row = at('twin-everyone-start-publish');
    expect(row).toContain('accessibilityLabel={everyoneCardLabel}');
    expect(row).toContain('<Text style={styles.rowLabel}>{everyoneCardLabel}</Text>');
    expect(home.match(/zh: '公开名片' \}\)/g)).toHaveLength(1);
  });
});

describe('私下问它一句', () => {
  const edit = read('src/screens/four-zone/TwinEveryoneEditScreen.tsx');
  const ask = edit.slice(edit.indexOf('function AskCard('), edit.indexOf('function NotesCard('));
  const failedAt = ask.indexOf("if (result.kind !== 'answered') {");

  it('empties the box after an answer, unless something new was typed while it thought', () => {
    const cleared = ask.indexOf("setQuestion((current) => (current.trim() === asking ? '' : current));");
    expect(failedAt).toBeGreaterThan(0);
    expect(cleared).toBeGreaterThan(failedAt);
    expect(cleared).toBeLessThan(ask.indexOf('setAsked({ question: asking, answer: result.answer });'));
  });

  it('keeps the question after a failure, so a retry sends the same key', () => {
    const failed = ask.slice(failedAt, ask.indexOf('draft.current = null;'));
    expect(failed).toContain("page.fail('ask', result);");
    expect(failed).not.toContain('setQuestion');
  });
});
