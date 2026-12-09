/**
 * m154 fix 5 (12-08 retest): the empty 自动化 page quoted its example with English quotes, "每天早上 8 点…". Chinese UI
 * text quotes with 「」; English text keeps its own quotes.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const ZH_SEGMENT = /zh:\s*('(?:[^'\\]|\\.)*'|`[^`]*`)/g;

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === '__mocks__' || entry.name === 'node_modules') continue;
      out.push(...sourceFiles(full));
    } else if (/\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe('quotes in Chinese UI text', () => {
  it('the empty 自动化 page quotes its example with 「」', () => {
    const screen = fs.readFileSync(path.join(ROOT, 'src/screens/four-zone/TwinAutomationsScreen.tsx'), 'utf8');
    expect(screen).toContain('在对话里说「每天早上 8 点把日程发到 Telegram」');
    expect(screen).not.toContain('说"每天早上');
  });

  it('no zh string in the app uses English double quotes', () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(path.join(ROOT, 'src'))) {
      const text = fs.readFileSync(file, 'utf8');
      for (const match of text.matchAll(ZH_SEGMENT)) {
        if (/"[^"\n]*"/.test(match[1])) offenders.push(`${path.relative(ROOT, file)}: ${match[1].slice(0, 60)}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
