/**
 * O-14 (12-06 inventory, E335): the phone's screens, components and navigation may only have fewer lines of developer
 * wording (shared/types/developer-words.ts, the list the web and the desktop use too) than developer-words-baseline.json
 * says; the baseline is the list still to fix. After fixing a file, lower its count there (or run this test once with
 * DEVELOPER_WORDS_WRITE_BASELINE=1 to write the file again).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  DEVELOPER_WORD_PATTERN_V1,
  compareDeveloperWordCounts,
  developerWordLiterals,
  type DeveloperWordBaselineV1,
} from '../../../shared/types/developer-words';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const DIRS = ['src/screens', 'src/components', 'src/navigation'];
const BASELINE_FILE = path.join(__dirname, 'developer-words-baseline.json');

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!['__tests__', '__mocks__', 'node_modules'].includes(entry.name)) out.push(...sources(p));
    } else if (/\.(tsx|ts)$/.test(entry.name) && !/\.(test|spec)\./.test(entry.name)) out.push(p);
  }
  return out;
}

describe('O-14: developer wording on the phone', () => {
  it('no screen gains developer wording, and the baseline comes down with every fix', () => {
    const counts: Record<string, number> = {};
    for (const d of DIRS) {
      for (const f of sources(path.join(ROOT, d))) {
        const n = developerWordLiterals(fs.readFileSync(f, 'utf8')).length;
        if (n > 0) counts[path.relative(ROOT, f).split(path.sep).join('/')] = n;
      }
    }
    if (process.env.DEVELOPER_WORDS_WRITE_BASELINE === '1') {
      const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
      const out: DeveloperWordBaselineV1 = { version: 1, pattern: DEVELOPER_WORD_PATTERN_V1.source, files: sorted };
      fs.writeFileSync(BASELINE_FILE, `${JSON.stringify(out, null, 2)}\n`);
    }
    const baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) as DeveloperWordBaselineV1;
    expect(baseline.pattern).toBe(DEVELOPER_WORD_PATTERN_V1.source);
    expect(compareDeveloperWordCounts(counts, baseline)).toEqual({ over: [], under: [] });
  });

  it('m154 fix 9: the phone baseline is empty (38 lines in 9 files were fixed), so any new one fails', () => {
    const baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) as DeveloperWordBaselineV1;
    expect(baseline.files).toEqual({});
  });

  it('the shared check finds what it should and skips comments and keys', () => {
    expect(developerWordLiterals("const a = t({ zh: '正在核对权威映射', en: 'x' });").map((h) => h.text)).toEqual(['正在核对权威映射']);
    expect(developerWordLiterals("// 权威读取\n/* canonical owner */\nconst k = 'canonical';")).toEqual([]);
    expect(developerWordLiterals("const b = 'The page fails closed.';")).toEqual([{ line: 1, text: 'The page fails closed.' }]);
  });

  it('the error screen follows the app language (it was English only)', () => {
    const boundary = fs.readFileSync(path.join(ROOT, 'src', 'components', 'AppErrorBoundary.tsx'), 'utf8');
    expect(boundary).toContain("title: { zh: '出了点问题', en: 'Something went wrong' },");
    expect(boundary).toContain('<Text style={styles.title}>{COPY.title[lang]}</Text>');
    expect(boundary).not.toContain('<Text style={styles.title}>Something went wrong</Text>');
  });
});
