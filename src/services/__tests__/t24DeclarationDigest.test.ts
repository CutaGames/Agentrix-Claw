/**
 * R13 review M5: the T-24 journey row's made-up test device (`scripts/journeys/rows/_t24_testdevice.py`) signs a
 * capability declaration digest it computes in Python (`canonical` = json.dumps sort_keys, no whitespace,
 * ensure_ascii=False). The server checks it with `deviceCapabilityDeclarationDigestV0`. The canonical text and digest
 * below are what the Python helper prints for this declaration (run on 12-03); the shared function must give the same
 * bytes, or the row stops at 上报能力 on staging.
 */
import { deviceCapabilityDeclarationCanonicalV0, deviceCapabilityDeclarationDigestV0 } from '../../../shared/types/device-capability';

const DECLARATION = {
  schemaVersion: 0,
  declarationId: '11111111-2222-4333-8444-555555555555',
  deviceId: `dev_${'a'.repeat(32)}`,
  kind: 'desktop',
  shellBindingRef: { type: 'shell_session_binding', id: 'ssb_1', version: 1 },
  attestedBy: 'device_key',
  signerRef: 'dsc_1',
  items: [{ type: 'llm.generate.v1', category: 'compute', state: 'available', limits: { maxOutputTokens: 1024, maxConcurrentJobs: 1 } }],
  conditions: { onPower: true, thermalOk: true, idle: true },
  observedAt: '2026-12-03T00:00:00Z',
  expiresAt: '2026-12-03T00:10:00Z',
};

const PYTHON_CANONICAL =
  '{"attestedBy":"device_key","conditions":{"idle":true,"onPower":true,"thermalOk":true},"declarationId":"11111111-2222-4333-8444-555555555555",' +
  '"deviceId":"dev_aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","expiresAt":"2026-12-03T00:10:00Z","items":[{"category":"compute","limits":{"maxConcurrentJobs":1,' +
  '"maxOutputTokens":1024},"state":"available","type":"llm.generate.v1"}],"kind":"desktop","observedAt":"2026-12-03T00:00:00Z","schemaVersion":0,' +
  '"shellBindingRef":{"id":"ssb_1","type":"shell_session_binding","version":1},"signerRef":"dsc_1"}';
const PYTHON_DIGEST = 'sha256:a2cfe7162c2a3a6047653d398b30bea669dc21ec07abf37f0642f188ae9fe6d4';

describe('T-24 test device: the Python declaration digest is the server one (review M5)', () => {
  it('same canonical JSON, byte for byte', () => {
    expect(deviceCapabilityDeclarationCanonicalV0(DECLARATION as never)).toBe(PYTHON_CANONICAL);
  });

  it('same digest', () => {
    expect(deviceCapabilityDeclarationDigestV0(DECLARATION as never)).toBe(PYTHON_DIGEST);
  });
});
