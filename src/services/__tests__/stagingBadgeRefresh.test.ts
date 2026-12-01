/**
 * C-15 F-8: the preview badge read staging's health once at start, so 连不上 staging stayed up after the network came
 * back. It now reads again while staging cannot be reached: on a timer, when the app comes back to the front and when
 * the server answers again; each read gives up after PROBE_TIMEOUT_MS instead of hanging.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { probeStagingGate } from '../stagingSwitch';

const read = (relative: string) =>
  fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('the staging badge', () => {
  const badge = read('src/components/StagingBadge.tsx');

  it('reads again on every new attempt, and each read gives up in time', () => {
    expect(badge).toContain("import { onReconnect, PROBE_INTERVAL_MS, PROBE_TIMEOUT_MS } from '../services/connectivity';");
    expect(badge).toContain('const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);');
    expect(badge).toContain('void probeStagingGate((url) => fetch(url, { signal: controller.signal }), API_BASE).then((result) => {');
    expect(badge).toContain('      controller.abort();\n    };\n  }, [attempt]);\n');
  });

  it('while staging cannot be reached: on a timer, back in front, and when the server answers again', () => {
    expect(badge).toContain("    if (probe !== 'unreachable') return;\n    const again = () => setAttempt((n) => n + 1);\n");
    expect(badge).toContain('const timer = setInterval(again, PROBE_INTERVAL_MS);');
    expect(badge).toContain('const stopReconnect = onReconnect(again);');
    expect(badge).toContain("if (state === 'active') again();");
    expect(badge).toContain('      clearInterval(timer);\n      stopReconnect();\n      appState.remove();\n    };\n  }, [probe]);\n');
  });

  it('a read that was given up on counts as cannot reach', async () => {
    const aborted = Object.assign(new Error('Aborted'), { name: 'AbortError' });
    await expect(probeStagingGate(async () => Promise.reject(aborted), 'https://stg.agentrix.top/api')).resolves.toBe('unreachable');
  });
});
