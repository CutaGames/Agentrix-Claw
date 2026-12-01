/**
 * C-18 N-12, N-13: on 公开状态, the 「停止会覆盖」 list showed a green 「已停止」 on the rows of a twin that was not
 * stopped (before a stop the server's `converged` only means nothing is pending), and 「公开于」 showed the UTC day.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { twinPublishedOn } from '../twinStatus';

describe('twinPublishedOn', () => {
  it("gives the day on this phone's calendar, not the UTC day", () => {
    expect(twinPublishedOn(new Date(2026, 10, 22, 2, 35).toISOString())).toBe('2026-11-22');
    expect(twinPublishedOn(new Date(2026, 10, 22, 23, 30).toISOString())).toBe('2026-11-22');
  });

  it('says nothing for a time it cannot read', () => {
    expect(twinPublishedOn('not a time')).toBe('');
  });
});

describe('the 公开状态 screen', () => {
  const screen = fs.readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'four-zone', 'TwinStatusScreen.tsx'), 'utf8');

  it('says 会停止 in a plain colour before a stop, and 已停止 only once stopped', () => {
    const before = screen.indexOf("if (!stopped) return pick(lang, '会停止', 'would stop');");
    expect(before).toBeGreaterThan(-1);
    expect(screen.indexOf("if (status === 'converged') return pick(lang, '已停止', 'stopped');")).toBeGreaterThan(before);
    expect(screen).toContain('{targetStatusLabel(target.status, stopped, lang)}');
    expect(screen).toMatch(/: !stopped\n\s+\? styles\.tonePlain\n\s+: target\.status === 'converged'\n\s+\? styles\.toneReady/);
    expect(screen).toContain('tonePlain: { color: c.textSecondary,');
  });

  it('shows 公开于 as the local day', () => {
    expect(screen).toContain("const publishedOn = status?.visibility === 'public' && status.publishedAt ? twinPublishedOn(status.publishedAt) : '';");
    expect(screen).not.toContain('publishedAt.slice(0, 10)');
  });
});
