/**
 * QA-16 (12-01, qa-android a100–a102): in 分身 → 关系簿 ① a tap on a person seemed to do nothing (the details opened at the
 * foot of the page, out of sight), ② the swap code was read out as 「分身名片二维码」, ③ rows with no name looked the same.
 */
import * as fs from 'fs';
import * as path from 'path';
import { relationshipRowMet, relationshipRowWhen } from '../relationshipRowWords';

const read = (rel: string) => fs.readFileSync(path.join(__dirname, '../../..', rel), 'utf8');

describe('关系簿 rows', () => {
  it('③ a row says the time of the last contact, in local time, and where you met and the event when written', () => {
    const at = '2026-11-22T06:05:00.000Z';
    const d = new Date(at);
    const two = (n: number) => String(n).padStart(2, '0');
    expect(relationshipRowWhen(at, 'zh')).toBe(`${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${two(d.getHours())}:${two(d.getMinutes())}`);
    expect(relationshipRowWhen(at, 'en')).toMatch(/^[A-Z][a-z]{2} \d{1,2}, 2026 \d\d:\d\d$/);
    expect(relationshipRowWhen('not a time', 'zh')).toBe('not a time');
    expect(relationshipRowMet({ metNote: '咖啡馆', eventTag: '周末市集' })).toEqual({ zh: '在哪认识：咖啡馆 · 活动：周末市集', en: 'Met at: 咖啡馆 · Event: 周末市集' });
    expect(relationshipRowMet({ metNote: null, eventTag: '市集' })?.zh).toBe('活动：市集');
    expect(relationshipRowMet({ metNote: '  ', eventTag: null })).toBeNull();
  });

  it('① a tap opens the person under its own row, says there what went wrong, and a second tap closes it', () => {
    const screen = read('src/screens/four-zone/TwinRelationshipsScreen.tsx');
    expect(screen).toContain('onPress={() => toggle(item.contactRef)}');
    expect(screen).toContain('accessibilityState={{ expanded: isOpen, busy: opening }}');
    expect(screen).toMatch(/\{isOpen && open \? <ContactDetail open=\{open\}/);
    expect(screen).toContain('testID={`twin-relationship-problem-${item.contactRef}`}');
    expect(screen).toMatch(/if \(open\?\.contactRef === contactRef\) \{\s*setOpen\(null\);\s*return;\s*\}/);
    // The details are drawn once, inside the list, not at the foot of the page.
    expect(screen.match(/<ContactDetail /g)).toHaveLength(1);
    expect(screen.indexOf('<ContactDetail ')).toBeLessThan(screen.indexOf('</React.Fragment>'));
    expect(screen).not.toContain('twin-relationships-notice');
    expect(screen).toContain('${relationshipRowWhen(item.lastContactAt, lang)}');
  });

  it('② the swap code is read out as a one-time code; the twin card code keeps its name', () => {
    const qr = read('src/screens/four-zone/TwinQrScreen.tsx');
    expect(qr).toContain("const qrLabel = exchangeRef ? (lang === 'zh' ? '交换名片的一次性码' : 'One-time code to swap cards') : lang === 'zh' ? '分身名片二维码' : 'QR code for your twin card';");
    expect(qr).toContain('<View style={styles.qr} accessible accessibilityLabel={qrLabel} testID="twin-qr-code">');
  });
});
