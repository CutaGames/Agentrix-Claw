/**
 * O-13 (12-06 inventory, E341): the phone's screens, components and navigation may only have fewer string literals with
 * an old name or old brand word (shared/types/product-terms.ts, the table the web and the desktop use too) than
 * product-terms-baseline.json says; the baseline is the list still to rename. A count that comes down passes; lower
 * the baseline then (or run this test once with PRODUCT_TERMS_WRITE_BASELINE=1 to write the file again).
 */
import { describe, it, expect } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import {
  PRODUCT_TERMS_V1,
  PRODUCT_TERM_SCAN_SIGNATURE_V1,
  compareProductTermCounts,
  productTermLiterals,
  type ProductTermBaselineV1,
} from '../../../shared/types/product-terms';

const ROOT = path.resolve(__dirname, '..', '..', '..');
const DIRS = ['src/screens', 'src/components', 'src/navigation'];
const BASELINE_FILE = path.join(__dirname, 'product-terms-baseline.json');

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

describe('O-13: old names and old brand words on the phone', () => {
  it('no screen gains an old name, and the baseline only comes down', () => {
    const counts: Record<string, number> = {};
    for (const d of DIRS) {
      for (const f of sources(path.join(ROOT, d))) {
        const n = productTermLiterals(fs.readFileSync(f, 'utf8')).length;
        if (n > 0) counts[path.relative(ROOT, f).split(path.sep).join('/')] = n;
      }
    }
    if (process.env.PRODUCT_TERMS_WRITE_BASELINE === '1') {
      const sorted = Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b)));
      const out: ProductTermBaselineV1 = { version: 1, words: PRODUCT_TERM_SCAN_SIGNATURE_V1, files: sorted };
      fs.writeFileSync(BASELINE_FILE, `${JSON.stringify(out, null, 2)}\n`);
    }
    const baseline = JSON.parse(fs.readFileSync(BASELINE_FILE, 'utf8')) as ProductTermBaselineV1;
    expect(baseline.words).toBe(PRODUCT_TERM_SCAN_SIGNATURE_V1);
    expect(compareProductTermCounts(counts, baseline).over).toEqual([]);
  });

  it('the table has the 10 names the owner took, and the check skips comments', () => {
    expect(PRODUCT_TERMS_V1.map((term) => term.zh)).toEqual(['电脑上', '绑定', 'AI 账号与密钥', '本机模型', '运行在哪', '急停记录', '设备出租', '需要你', '日程', '信任与信誉']);
    expect(productTermLiterals("// 待我处理\nconst a = t({ zh: '待我处理', en: 'For you' });").map((hit) => hit.word)).toEqual(['待我处理']);
    expect(productTermLiterals("const b = 'Agentrix Claw';")).toHaveLength(1);
  });
});
