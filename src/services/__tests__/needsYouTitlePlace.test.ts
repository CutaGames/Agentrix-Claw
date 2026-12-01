/**
 * C-85 #3 ④ (iOS): the 需要你 title sat at y≈95 pt right after sign-up and at y≈155 pt after coming back from another
 * tab. Coming back reads the page again (useReadAgainOnFocus) and the pull-to-refresh spinner followed those reads
 * (`isRefetching`), so the refresh control opened above the title. It now shows for a pull only.
 */
import { describe, expect, it } from '@jest/globals';
import * as fs from 'fs';
import * as path from 'path';

const matters = fs.readFileSync(path.join(__dirname, '../../screens/four-zone/MattersHomeScreen.tsx'), 'utf8');

describe('需要你 keeps its title in one place', () => {
  it('the spinner is for a pull, not for the reads coming back to the tab makes', () => {
    expect(matters).not.toMatch(/const refreshing = [^;]*isRefetching/);
    expect(matters).toContain('const [refreshing, setRefreshing] = React.useState(false);');
    expect(matters).toContain('void Promise.allSettled(reads).finally(() => setRefreshing(false));');
    expect(matters).toContain('refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}');
  });
});
