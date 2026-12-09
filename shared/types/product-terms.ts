/**
 * O-13 / O-11 (12-06 inventory, E341): one table of what Agentrix calls things, for the web, the phone, the desktop
 * and the hosted Agent's own prompt.
 *
 * - `PRODUCT_TERMS_V1`: the 10 names the inventory recommended (owner 12-09: "都按照推荐"). Each has the preferred
 *   Chinese and English and the older phrasings it replaces (inventory matrix, sheet 3, O-13 row).
 * - `PRODUCT_BRAND_OLD_WORDS_V1`: brand wording that is gone (the product is Agentrix everywhere).
 * - `PRODUCT_GLOSSARY_V1`: a dozen product words, one sentence each (what it is, where to find it). The hosted Agent's
 *   base prompt carries the short version (`productGlossaryNoteV1`), so asked about its own product it answers from
 *   this instead of searching the web.
 *
 * Each surface has a test (beside the developer-words one) that counts, per shipped source file, the string literals
 * that still carry an old phrasing (`PRODUCT_TERM_SCAN_WORDS_V1`; comments do not count) and compares them with a
 * baseline file next to the test. A count may only go down; a file not in the baseline must have none.
 */
import { stripSourceComments } from './developer-words';

export interface ProductTermV1 {
  key: string;
  zh: string;
  en: string;
  /** Older phrasings this name replaces, as they appear in the three surfaces. */
  replaces: readonly string[];
  /**
   * The subset of `replaces` the surface check scans for. Phrasings that also mean something else (「计划」 is the
   * chat's plan mode, 「这台电脑」 is right inside the desktop app, 「扫码登录」 is the QR sign-in) are not scanned.
   */
  scan: readonly string[];
}

export const PRODUCT_TERMS_V1: readonly ProductTermV1[] = Object.freeze([
  { key: 'on_computer', zh: '电脑上', en: 'On your computer', replaces: ['桌面控制', '这台电脑'], scan: ['桌面控制'] },
  { key: 'link_device', zh: '绑定', en: 'Link', replaces: ['配对', '扫码登录'], scan: ['配对'] },
  {
    key: 'ai_accounts_keys',
    zh: 'AI 账号与密钥',
    en: 'AI accounts & keys',
    replaces: ['AI 厂商与订阅', '自己的 key 和订阅', '模型与密钥'],
    scan: ['AI 厂商与订阅', '自己的 key 和订阅', '模型与密钥'],
  },
  { key: 'local_model', zh: '本机模型', en: 'On-device model', replaces: ['本地 AI 模型'], scan: ['本地 AI 模型'] },
  { key: 'where_it_runs', zh: '运行在哪', en: 'Where it runs', replaces: ['运行方式'], scan: ['运行方式'] },
  { key: 'stop_log', zh: '急停记录', en: 'Stop log', replaces: ['急停回执', '电脑急停记录'], scan: ['急停回执', '电脑急停记录'] },
  {
    key: 'device_rental',
    zh: '设备出租',
    en: 'Device rental',
    replaces: ['出租收入（测试）', '出租（试验）'],
    scan: ['出租收入（测试）', '出租（试验）'],
  },
  { key: 'needs_you', zh: '需要你', en: 'Needs you', replaces: ['待我处理', '待你确认'], scan: ['待我处理', '待你确认'] },
  { key: 'schedule', zh: '日程', en: 'Schedule', replaces: ['计划'], scan: [] },
  {
    key: 'trust_reputation',
    zh: '信任与信誉',
    en: 'Trust & reputation',
    replaces: ['元神', 'Soul Core', '灵魂钥'],
    scan: ['元神', 'Soul Core', '灵魂钥'],
  },
]);

/** Brand wording that is gone: the product is Agentrix on every surface. */
export const PRODUCT_BRAND_OLD_WORDS_V1: readonly string[] = Object.freeze(['Agentrix Claw', 'Powered by OpenClaw', '🦀']);

/** Every phrasing the surface check counts, the old names first and then the old brand words. */
export const PRODUCT_TERM_SCAN_WORDS_V1: readonly string[] = Object.freeze([
  ...PRODUCT_TERMS_V1.flatMap((term) => term.scan),
  ...PRODUCT_BRAND_OLD_WORDS_V1,
]);

export interface ProductGlossaryEntryV1 {
  key: string;
  zh: string;
  en: string;
  /** What it is, in one sentence (English: the prompt is English; the names stay in both languages). */
  what: string;
  /** Where the owner finds it on the phone (the four tabs: 伙伴, 事项, 分身, 我的). */
  where: string;
}

export const PRODUCT_GLOSSARY_V1: readonly ProductGlossaryEntryV1[] = Object.freeze([
  { key: 'passport', zh: 'Agent 护照', en: 'Agent passport', what: "the Agent's identity card (who it is, what it does, its record)", where: '分身 → Agent 护照' },
  { key: 'twin', zh: '分身', en: 'Twin', what: "the owner's public side that answers visitors, takes bookings and shows a card", where: '分身 tab' },
  { key: 'pass', zh: '通行证', en: 'Pass', what: 'a share link to the passport that the owner can limit, shorten or revoke', where: '分身 → Agent 护照' },
  { key: 'needs_you', zh: '需要你', en: 'Needs you', what: 'things waiting for the owner to approve or answer', where: '事项 tab' },
  { key: 'schedule', zh: '日程', en: 'Schedule', what: "the owner's upcoming events and calendar", where: '事项 → 日程' },
  { key: 'meet', zh: '约个时间', en: 'Find a time', what: 'the Agent finds a time that works with other people', where: '分身 tab' },
  { key: 'referral', zh: '转介', en: 'Referral', what: 'introducing a client to a peer, with the client agreeing first', where: '分身 tab' },
  { key: 'connections', zh: '连接', en: 'Connections', what: 'apps and calendars the Agent may use', where: '我的 → 连接' },
  { key: 'automation', zh: '自动化', en: 'Automation', what: 'a task the Agent repeats on a schedule or trigger', where: '伙伴 → 活动' },
  { key: 'bring_in', zh: '带入', en: 'Bring in', what: "importing the owner's files and notes so the Agent can use them", where: '我的 → 带入与备份' },
  { key: 'on_computer', zh: '电脑上', en: 'On your computer', what: 'work the Agent does on the linked desktop app', where: '事项 → 电脑上' },
  { key: 'stop', zh: '急停', en: 'Emergency stop', what: "stops everything the Agent is doing at once; 急停记录 lists each stop", where: '我的 → 权限与急停' },
  { key: 'trust_reputation', zh: '信任与信誉', en: 'Trust & reputation', what: "what the Agent is allowed to do on its own and its track record", where: '我的 → 信任与信誉' },
  { key: 'ai_accounts_keys', zh: 'AI 账号与密钥', en: 'AI accounts & keys', what: "the owner's own AI subscriptions or keys the Agent can run on", where: '我的 → 套餐与模型' },
]);

/**
 * The short glossary for the hosted Agent's base prompt (both chat paths build it in one place). Leaves out the
 * passport, which the existing passport note already explains.
 */
export function productGlossaryNoteV1(): string {
  const entries = PRODUCT_GLOSSARY_V1.filter((entry) => entry.key !== 'passport')
    .map((entry) => `${entry.zh} (${entry.en}): ${entry.what} [${entry.where}]`)
    .join('; ');
  // Review L6: the places in brackets are the mobile App's (位置指手机 App); the web and desktop lay them out differently.
  return `Agentrix words the owner may use (answer from these, do not search the web for them; places in brackets are in the mobile App, 位置指手机 App): ${entries}.`;
}

export interface ProductTermHitV1 {
  line: number;
  word: string;
  text: string;
}

/** The one-line string literals of a source file that carry an old phrasing or old brand word (comments do not count). */
export function productTermLiterals(source: string, words: readonly string[] = PRODUCT_TERM_SCAN_WORDS_V1): ProductTermHitV1[] {
  const hits: ProductTermHitV1[] = [];
  stripSourceComments(source)
    .split('\n')
    .forEach((code, index) => {
      for (const match of code.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
        const text = match[2];
        const word = words.find((candidate) => text.includes(candidate));
        if (word) hits.push({ line: index + 1, word, text });
      }
    });
  return hits;
}

export interface ProductTermBaselineV1 {
  version: 1;
  /** `PRODUCT_TERM_SCAN_WORDS_V1` joined by '|' when the baseline was written. */
  words: string;
  files: Record<string, number>;
}

export const PRODUCT_TERM_SCAN_SIGNATURE_V1 = PRODUCT_TERM_SCAN_WORDS_V1.join('|');

/**
 * Files whose count went above their baseline (or that are not in it). Only going up fails: other lanes lower these
 * counts while they rename, and a lower count is the goal; lower the baseline with the surface test's
 * PRODUCT_TERMS_WRITE_BASELINE=1 when convenient (the `under` list says which files can come down).
 */
export function compareProductTermCounts(
  counts: Record<string, number>,
  baseline: ProductTermBaselineV1,
): { over: string[]; under: string[] } {
  const over: string[] = [];
  const under: string[] = [];
  for (const [file, count] of Object.entries(counts)) {
    const allowed = baseline.files[file] ?? 0;
    if (count > allowed) over.push(`${file}: ${count} (baseline ${allowed})`);
  }
  for (const [file, allowed] of Object.entries(baseline.files)) {
    if ((counts[file] ?? 0) < allowed) under.push(`${file}: ${counts[file] ?? 0} (baseline ${allowed})`);
  }
  return { over: over.sort(), under: under.sort() };
}
