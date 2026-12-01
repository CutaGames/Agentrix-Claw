/**
 * C-16 N-5, the twin home half: 待复核 on the twin home stayed where it was when a visitor asked something new while
 * the app was open (the home read once, then kept its 30-second cache). The counts are now read again when the 分身 tab
 * comes into view and when the app comes back to the front, and the page can be pulled to read everything again.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';
import { TWIN_EVERYONE_QUERY_KEY } from '../twinEveryonePages';

const read = (relative: string) => fs.readFileSync(path.join(__dirname, '../../..', relative), 'utf8').replace(/\r\n/g, '\n');

describe('the twin home reads its counts again', () => {
  const home = read('src/screens/four-zone/TwinHomeScreen.tsx');

  it('when the tab comes into view and when the app comes back to the front, without starting a read twice', () => {
    expect(home).toContain("import { useFocusEffect, useNavigation } from '@react-navigation/native';");
    expect(home).toContain("void queryClient.invalidateQueries({ queryKey: ['four-zone', 'twin-everyone'] }, { cancelRefetch: false });");
    expect(home).toContain(
      "if (canRead) void queryClient.invalidateQueries({ queryKey: ['four-zone', 'twin-review', agentAccountId] }, { cancelRefetch: false });",
    );
    expect(home).toMatch(
      /useFocusEffect\(\n\s+useCallback\(\(\) => \{\n\s+readCountsAgain\(\);\n\s+const front = AppState\.addEventListener\('change', \(state\) => \{\n\s+if \(state === 'active'\) readCountsAgain\(\);\n\s+\}\);\n\s+return \(\) => front\.remove\(\);/,
    );
  });

  it('reads the same queries the other pages share', () => {
    expect([...TWIN_EVERYONE_QUERY_KEY]).toEqual(['four-zone', 'twin-everyone']);
    expect(home).toContain("queryKey: ['four-zone', 'twin-everyone'],");
    expect(home).toContain("queryKey: ['four-zone', 'twin-review', agentAccountId],");
  });

  it('can be pulled on the three pages that show content, by an account only', () => {
    expect(home).toContain('const refresh = signedIn ? <RefreshControl refreshing={pulling} onRefresh={() => void pullAgain()} /> : undefined;');
    expect(home.match(/refreshControl=\{refresh\}/g)).toHaveLength(3);
    expect(home).toContain('...(canRead && hasTwin ? [status.refetch(), review.refetch(), publicCard.refetch()] : []),');
    for (const id of ['<View style={styles.headerRow}>', 'testID="twin-everyone-start-card"', 'testID="twin-start-card"']) {
      const at = home.indexOf(id);
      expect(home.slice(home.lastIndexOf('<ScrollView', at), at)).toContain('refreshControl={refresh}');
    }
  });
});
