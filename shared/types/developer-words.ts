/**
 * O-14 (12-06 inventory, E335): words written for developers that a person using Agentrix should never read. One list
 * for the web, the phone and the desktop. Production QA found 「权威读取成功：当前没有已连接的日历。」 on the web 计划 page
 * and 「正在核对 owner、Agent 与 Soul Core 映射。」 on every web Agent module page; the inventory counted hundreds of lines
 * like them across the three surfaces.
 *
 * Each surface has a test that counts, per source file, the string literals that carry one of these words (comments do
 * not count) and compares the counts with a baseline file next to the test. A file may only go down; a file that is not
 * in the baseline must have none. The baseline is the list still to fix, page by page, the most visited pages first.
 */
export const DEVELOPER_WORD_PATTERN_V1 =
  /权威|回读|投影|失败闭合|失败关闭|owner-scoped|canonical|枚举|authoritative|fail(?:s|ed)? closed|后端/i;

/** The source with its comments removed; line breaks are kept so line numbers stay right. */
export function stripSourceComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ''))
    .replace(/(^|[\s;,({])\/\/[^\n]*/g, '$1');
}

export interface DeveloperWordHitV1 {
  line: number;
  text: string;
}

/**
 * The one-line string literals (quotes or backticks) of a source file that carry a developer word and read like text
 * for people (they hold Chinese or a space), so keys and identifiers such as 'canonical' do not count.
 */
export function developerWordLiterals(source: string): DeveloperWordHitV1[] {
  const hits: DeveloperWordHitV1[] = [];
  stripSourceComments(source)
    .split('\n')
    .forEach((code, index) => {
      for (const match of code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        const text = match[2];
        if (DEVELOPER_WORD_PATTERN_V1.test(text) && /[\u4e00-\u9fff]|\s/.test(text)) hits.push({ line: index + 1, text });
      }
    });
  return hits;
}

export interface DeveloperWordBaselineV1 {
  version: 1;
  pattern: string;
  files: Record<string, number>;
}

/**
 * Compares the counts of a surface with its baseline: files above their baseline count (or not in it at all) and
 * files below it (the baseline should come down with them). Paths are relative and use '/'.
 */
export function compareDeveloperWordCounts(
  counts: Record<string, number>,
  baseline: DeveloperWordBaselineV1,
): { over: string[]; under: string[] } {
  const over: string[] = [];
  const under: string[] = [];
  for (const [file, count] of Object.entries(counts)) {
    const allowed = baseline.files[file] ?? 0;
    if (count > allowed) over.push(`${file}: ${count} (baseline ${allowed})`);
  }
  for (const [file, allowed] of Object.entries(baseline.files)) {
    const count = counts[file] ?? 0;
    if (count < allowed) under.push(`${file}: ${count} (baseline ${allowed})`);
  }
  return { over: over.sort(), under: under.sort() };
}
