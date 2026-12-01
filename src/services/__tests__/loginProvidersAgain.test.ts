/**
 * C-16 N-3: a sign-in page opened offline kept the fallback methods (「用 Google 继续」 and 「更多方式」) after the network
 * came back, until the app was swiped away: the M-26 "read again once connected" did not cover `/auth/providers`,
 * which the page reads outside React Query. A failed read is now tried again when the server answers again and when
 * the app comes back to the front; the fallback stays on screen meanwhile, with no spinner.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { readAuthProviders } from '../authProviders';

const screen = fs
  .readFileSync(path.resolve(__dirname, '..', '..', 'screens', 'auth', 'LoginScreen.tsx'), 'utf8')
  .replace(/\r\n/g, '\n');

describe('the sign-in page reads its methods again after a failed read', () => {
  it('reads again on each attempt', () => {
    expect(screen).toContain('const [providersAttempt, setProvidersAttempt] = useState(0);');
    expect(screen).toMatch(/void readAuthProviders\(\)\.then\(\(value\) => \{\n\s+if \(alive\) setProviders\(\{ kind: 'ready', value \}\);\n\s+\}\);\n\s+return \(\) => \{\n\s+alive = false;\n\s+\};\n\s+\}, \[providersAttempt\]\);/);
  });

  it('only while the last read failed: when the server answers again, and when the app comes back to the front', () => {
    expect(screen).toContain("import { onReconnect } from '../../services/connectivity';");
    expect(screen).toContain("const providersFailed = providers.kind === 'ready' && providers.value === null;");
    const effect = screen.slice(screen.indexOf('if (!providersFailed) return undefined;'), screen.indexOf('}, [providersFailed]);'));
    expect(effect).toContain('const stopReconnect = onReconnect(again);');
    expect(effect).toContain("if (state === 'active') again();");
    expect(effect).toContain('stopReconnect();');
    expect(effect).toContain('front.remove();');
  });

  it('keeps the fallback on screen while it reads again', () => {
    expect(screen.split("{ kind: 'loading' }").length - 1).toBe(2);
    expect(screen).not.toContain("setProviders({ kind: 'loading' })");
  });

  it('the service does not keep a failure, so a read again really asks the server', async () => {
    let calls = 0;
    const transport = {
      request: async () => {
        calls += 1;
        throw new Error('Network request failed');
      },
    };
    await expect(readAuthProviders({ baseUrl: 'https://api.example.test/api', transport: transport as never })).resolves.toBeNull();
    await expect(readAuthProviders({ baseUrl: 'https://api.example.test/api', transport: transport as never })).resolves.toBeNull();
    expect(calls).toBe(2);
  });
});
