/**
 * C-18 (e05): on 扫描与生成 the selected tab was the theme's text on a fixed dark-navy fill, dark on dark in the light
 * theme, in the release build too. Selected tabs and choice chips now fill with the theme's primary and write onAccent on
 * it; the stat pills and the capture badge use the theme's surface, so both themes read.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const scan = fs.readFileSync(path.join(__dirname, '../../..', 'src/screens/me/ScanScreen.tsx'), 'utf8').replace(/\r\n/g, '\n');
const style = (name: string) => {
  const start = scan.indexOf(`\n  ${name}: {`);
  return start < 0 ? '' : scan.slice(start, scan.indexOf('\n  },', start) + 5);
};

describe('扫描与生成 reads in both themes', () => {
  it.each(['modeChip', 'choiceChip'])('a selected %s fills with primary and writes onAccent on it', (name) => {
    expect(style(`${name}Active`)).toContain('backgroundColor: colors.primary,');
    expect(style(`${name}TextActive`)).toContain('color: colors.onAccent,');
  });

  it('keeps no fixed dark fill under the theme text', () => {
    for (const hex of ['#12304d', '#0d1e31', '#1f4668', '#2f3746']) expect(scan).not.toContain(hex);
    expect(style('heroStatPill')).toContain('backgroundColor: colors.bgSecondary,');
    expect(style('captureBadge')).toContain('backgroundColor: colors.bgSecondary,');
  });
});
