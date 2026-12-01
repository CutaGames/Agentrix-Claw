/**
 * A5: the referral form pages keep the field being typed in above the keyboard, like the plan, ask and find forms (M-23):
 * 发起一次转介 (the peer's number near the bottom), 信得过的同行 (the draft message at the bottom, the add form) and 分身先聊
 * (the card's sentences and the conditions). They sit in TwinFormFrame; 信得过的同行 keeps its pull to read again.
 */
import * as fs from 'fs';
import * as path from 'path';

const read = (name: string) => fs.readFileSync(path.join(__dirname, '../../screens/four-zone', name), 'utf8');

describe('A5 referral forms and the keyboard', () => {
  it.each([
    ['TwinReferralStartScreen.tsx', 'referral-start'],
    ['TwinPeersScreen.tsx', 'twin-peers'],
    ['TwinPrechatSettingsScreen.tsx', 'twin-prechat-settings'],
  ])('%s is framed by TwinFormFrame', (name, testID) => {
    const source = read(name);
    expect(source).toContain("import { TwinFormFrame } from './TwinFormFrame';");
    const open = source.indexOf('<TwinFormFrame');
    expect(open).toBeGreaterThan(-1);
    expect(source.slice(open, source.indexOf('\n    >', open) > -1 ? source.indexOf('\n    >', open) + 6 : open + 400)).toContain(`testID="${testID}"`);
    expect(source).toContain('    </TwinFormFrame>\n  );\n}');
  });

  it('信得过的同行 keeps its pull to read again, and the frame passes it to its scroll view', () => {
    expect(read('TwinPeersScreen.tsx')).toMatch(/<TwinFormFrame\s+style=\{styles\.screen\}[^>]*refreshControl=\{<RefreshControl refreshing=\{pulling\} onRefresh=\{onPull\} \/>\}/);
    expect(read('TwinFormFrame.tsx')).toContain('refreshControl={props.refreshControl}');
  });
});
