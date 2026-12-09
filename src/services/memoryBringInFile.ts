/**
 * O-16 #6 (1.5.4): bringing in a file picked on the phone (我的 → 带入与备份). The file becomes the same archive the paste
 * path uploads, then goes through memoryBringIn.ts unchanged: safety check, preview, the owner ticks, write.
 *
 * Which files: the web picker's list (`PreferenceImportBeta.tsx`, accept=".zip,.json,.txt,.md"):
 * - `.txt` / `.md`: read as text and split into memories one per line, by the paste rules (packPastedMemories), as the web
 *   does for a plain text file. Rules files (CLAUDE.md, AGENTS.md …) are one instruction on the web, so they stay there.
 * - `.json`: a generic archive (`agentrix.generic-archive-items/2`, what another Agent exports) goes up as `items.json`;
 *   other JSON (a ChatGPT or Claude export) is read by the web's own parser only, so the phone says to use the web.
 * - `.zip`: an official ChatGPT / Claude export (or rules files) is converted by the web before upload
 *   (`resolveUploadArchive`), which the phone does not do, so it goes to the web; any other ZIP is sent as it is (the
 *   web does the same for a ZIP it does not recognize) and the server scans and previews it. When the server finds
 *   nothing in a picked file, the card says to use the web (bringInPrepareFailure).
 * How big: the server takes at most 128 MiB (`AGENT_PORTABILITY_MAX_COMPRESSED_BYTES`); the phone reads the whole file
 * into memory, so it stops lower (BRING_IN_FILE_LIMITS) and sends bigger files to the web.
 *
 * The picker is a native module that older builds do not have: it is loaded only when the owner taps (the loader is
 * injected; memoryBringInSession.ts passes a `require` inside a function), and a missing module is a plain answer.
 * Nothing here logs the file's name or content. No React Native import.
 */
import { GENERIC_ARCHIVE_ITEMS_SCHEMA_V2 } from '../../shared/types/agent-portability-archive-v2';
import {
  BRING_IN_FAILURE_COPY,
  BringInError,
  bringInArchive,
  packPastedMemories,
  storedZip,
  utf8,
  type BringInArchiveInput,
  type BringInFailure,
} from './memoryBringIn';

export type BringInFileKind = 'zip' | 'text' | 'json';

/** The web picker's list, by name. */
export const BRING_IN_FILE_EXTENSIONS: Readonly<Record<string, BringInFileKind>> = {
  '.zip': 'zip',
  '.json': 'json',
  '.txt': 'text',
  '.md': 'text',
};

export const BRING_IN_FILE_LIMITS = {
  /** An export archive, sent as it is. */
  zipBytes: 25 * 1024 * 1024,
  /** A text or JSON file read into memory (200 items of 2000 characters fit many times over). */
  textBytes: 5 * 1024 * 1024,
} as const;

/** The web's rules files, which it brings in whole as one instruction (official-export-pack.ts INSTRUCTION_FILE_NAMES). */
const RULE_FILE_NAMES = new Set(['claude.md', 'agents.md', 'gemini.md', 'copilot-instructions.md']);

export type BringInFileFailure =
  /** This build has no file picker (an older build or a development client without the module). */
  | 'no_picker'
  /** The picker would not open or gave nothing back. */
  | 'pick_failed'
  | 'wrong_type'
  | 'too_big'
  /** The file could not be read. */
  | 'unreadable_file'
  /** A kind of file only the web reads (a ChatGPT / Claude JSON export, a rules file). */
  | 'web_only';

export class BringInFileError extends Error {
  constructor(readonly failure: BringInFileFailure) {
    super(`memory bring-in file: ${failure}`);
    this.name = 'BringInFileError';
  }
}

export interface PickedBringInFile {
  name: string;
  /** Bytes, when the picker knows. */
  size: number | null;
  uri: string;
}

export type BringInFilePick = { status: 'canceled' } | { status: 'picked'; file: PickedBringInFile };

/** expo-document-picker's `getDocumentAsync`, as far as this file needs it. */
type DocumentPickerLike = {
  getDocumentAsync: (options: { type: string; copyToCacheDirectory: boolean; multiple: boolean }) => Promise<unknown>;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Opens the system file picker. `loadPicker` returns the expo-document-picker module; it runs here, at the tap, and a
 * throw or a module without `getDocumentAsync` is `no_picker`. Any file type is offered (Android often has no type for
 * `.md`), and the type is checked after the pick.
 */
export async function pickBringInFile(loadPicker: () => unknown): Promise<BringInFilePick> {
  let picker: DocumentPickerLike | null = null;
  try {
    const loaded = loadPicker();
    const candidate = isRecord(loaded) && isRecord(loaded.default) && typeof loaded.getDocumentAsync !== 'function' ? loaded.default : loaded;
    if (isRecord(candidate) && typeof candidate.getDocumentAsync === 'function') picker = candidate as unknown as DocumentPickerLike;
  } catch {
    picker = null;
  }
  if (!picker) throw new BringInFileError('no_picker');
  let result: unknown;
  try {
    result = await picker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true, multiple: false });
  } catch {
    throw new BringInFileError('pick_failed');
  }
  if (isRecord(result) && result.canceled === true) return { status: 'canceled' };
  const asset = isRecord(result) && Array.isArray(result.assets) && isRecord(result.assets[0]) ? result.assets[0] : null;
  if (!asset || typeof asset.uri !== 'string' || !asset.uri || typeof asset.name !== 'string') throw new BringInFileError('pick_failed');
  const size = typeof asset.size === 'number' && Number.isFinite(asset.size) && asset.size >= 0 ? asset.size : null;
  return { status: 'picked', file: { name: asset.name, size, uri: asset.uri } };
}

/** The kind of a picked file by its name, or `null` when it is not on the web's list. */
export function bringInFileKind(name: string): BringInFileKind | null {
  const lower = name.trim().toLowerCase();
  const dot = lower.lastIndexOf('.');
  if (dot < 0) return null;
  return BRING_IN_FILE_EXTENSIONS[lower.slice(dot)] ?? null;
}

function limitOf(kind: BringInFileKind): number {
  return kind === 'zip' ? BRING_IN_FILE_LIMITS.zipBytes : BRING_IN_FILE_LIMITS.textBytes;
}

export interface BringInFileReader {
  bytes: (uri: string) => Promise<Uint8Array>;
  text: (uri: string) => Promise<string>;
  /** The file's size in bytes before reading it, when the picker did not say (null: not known). */
  size?: (uri: string) => Promise<number | null>;
  /** Removes the picker's cache copy (debt3b review LOW-1); called once whatever happens, errors ignored. */
  discard?: (uri: string) => Promise<void>;
}

/**
 * Names the server reads only after the web turns them into a generic archive (official-export-pack.ts): a ChatGPT or
 * Claude export (conversations, memories, its account files) and the rules files. A ZIP holding one of them and no
 * generic archive (`items.json` / `preferences.json`) would reach the server as 「没有支持的条目」 (debt3b review MEDIUM-1).
 */
const OFFICIAL_EXPORT_NAMES = new Set([
  'conversations.json',
  'memories.json',
  'projects.json',
  'users.json',
  'user.json',
  'message_feedback.json',
  'model_comparisons.json',
  'shared_conversations.json',
  'chat.html',
  ...RULE_FILE_NAMES,
]);
const GENERIC_ARCHIVE_NAMES = new Set(['items.json', 'preferences.json']);

/**
 * The entry names of a ZIP, read from its central directory (names are plain there; nothing is unpacked). `null` when
 * the directory cannot be read.
 */
export function zipEntryNames(bytes: Uint8Array): string[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end record is the last 22 bytes plus a comment of at most 65535.
  let end = -1;
  for (let at = bytes.length - 22; at >= 0 && at >= bytes.length - 22 - 0xffff; at -= 1) {
    if (view.getUint32(at, true) === 0x06054b50) {
      end = at;
      break;
    }
  }
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const names: string[] = [];
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) return null;
    const nameLength = view.getUint16(at + 28, true);
    const extraLength = view.getUint16(at + 30, true);
    const commentLength = view.getUint16(at + 32, true);
    if (at + 46 + nameLength > bytes.length) return null;
    // Byte by byte: the names looked for are ASCII, so a non-ASCII name only has to stay different from them.
    names.push(String.fromCharCode(...bytes.subarray(at + 46, at + 46 + nameLength)));
    at += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

/** A ZIP the web would convert first (an official export) and the phone cannot: it goes to the web. */
function needsWebConversion(names: string[]): boolean {
  const bases = names.map((name) => (name.toLowerCase().split(/[\\/]/).pop() ?? ''));
  const atRoot = names.map((name) => name.toLowerCase());
  if (atRoot.some((name) => GENERIC_ARCHIVE_NAMES.has(name))) return false;
  return bases.some((base) => OFFICIAL_EXPORT_NAMES.has(base));
}

/**
 * Checks the type and the size (before reading, from the picker or the file itself, and again after; text by its UTF-8
 * bytes), reads the file and builds the archive for `prepareArchive`. Throws BringInFileError, or BringInError('nothing')
 * for a text file with no line to bring. The picked copy is discarded afterwards, whatever happened.
 */
export async function bringInFileArchive(file: PickedBringInFile, reader: BringInFileReader): Promise<BringInArchiveInput> {
  try {
    return await readBringInFile(file, reader);
  } finally {
    if (reader.discard) await reader.discard(file.uri).catch(() => undefined);
  }
}

async function readBringInFile(file: PickedBringInFile, reader: BringInFileReader): Promise<BringInArchiveInput> {
  const kind = bringInFileKind(file.name);
  if (!kind) throw new BringInFileError('wrong_type');
  const limit = limitOf(kind);
  let size = file.size;
  if (size === null && reader.size) size = await reader.size(file.uri).catch(() => null);
  if (size !== null && size > limit) throw new BringInFileError('too_big');
  if (kind === 'zip') {
    let bytes: Uint8Array;
    try {
      bytes = await reader.bytes(file.uri);
    } catch {
      throw new BringInFileError('unreadable_file');
    }
    if (bytes.length > limit) throw new BringInFileError('too_big');
    // A zip starts with a local file header (PK\x03\x04); anything else under a .zip name is not one.
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b || bytes[2] !== 0x03 || bytes[3] !== 0x04) throw new BringInFileError('wrong_type');
    const names = zipEntryNames(bytes);
    if (names && needsWebConversion(names)) throw new BringInFileError('web_only');
    return { archive: bytes, counts: null };
  }
  const base = file.name.trim().toLowerCase().split(/[\\/]/).pop() ?? '';
  if (RULE_FILE_NAMES.has(base)) throw new BringInFileError('web_only');
  let text: string;
  try {
    text = await reader.text(file.uri);
  } catch {
    throw new BringInFileError('unreadable_file');
  }
  if (text.length > limit || utf8(text).length > limit) throw new BringInFileError('too_big');
  if (kind === 'json') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = undefined;
    }
    if (isRecord(parsed) && parsed.schemaVersion === GENERIC_ARCHIVE_ITEMS_SCHEMA_V2 && Array.isArray(parsed.items)) {
      if (parsed.items.length === 0) throw new BringInError('nothing', 'no_items');
      return { archive: storedZip([{ name: 'items.json', bytes: utf8(text) }]), counts: null };
    }
    throw new BringInFileError('web_only');
  }
  const pasted = packPastedMemories(text);
  if (pasted.items.length === 0) throw new BringInError('nothing', 'no_lines');
  const { items, ...counts } = pasted;
  return { archive: bringInArchive(items), counts: { ...counts, kept: items.length } };
}

export type BringInFileWords = { zh: string; en: string };

const MB = (bytes: number) => Math.round(bytes / (1024 * 1024));

export const BRING_IN_FILE_COPY = {
  pick: { zh: '从手机里选文件', en: 'Pick a file on the phone' },
  picking: { zh: '正在读文件，再做安全检查，最多要两分钟。', en: 'Reading the file, then the safety check; this can take up to two minutes.' },
  hint: {
    zh: `可以选别的 Agent 导出的压缩包或记忆文件，或者文字文件，文字文件一行是一条记忆。ChatGPT、Claude 官方导出的压缩包要到网页上带入。压缩包最大 ${MB(BRING_IN_FILE_LIMITS.zipBytes)} 兆，文字文件最大 ${MB(BRING_IN_FILE_LIMITS.textBytes)} 兆。一样先看预览、勾选，确认后才写入。`,
    en: `Pick an archive or memory file another Agent exported, or a text file (.zip, .json, .txt, .md). In a text file each line is one memory. Official ChatGPT and Claude export archives are brought in on the web. Archives up to ${MB(BRING_IN_FILE_LIMITS.zipBytes)} MB, text files up to ${MB(BRING_IN_FILE_LIMITS.textBytes)} MB. You still see a preview, tick, and confirm before anything is written.`,
  },
  failure: {
    no_picker: { zh: '这个版本还不能在手机上选文件，请到网页上选。', en: 'This version cannot pick files on the phone yet. Pick the file on the web.' },
    pick_failed: { zh: '没能打开选文件，请再试一次，或者到网页上选。', en: 'Could not open the file picker. Try again, or pick the file on the web.' },
    wrong_type: { zh: '只能选导出的压缩包、记忆文件或文字文件。', en: 'Only an export archive or a text file (.zip, .json, .txt, .md) can be brought in.' },
    too_big: {
      zh: `文件太大：手机上压缩包最大 ${MB(BRING_IN_FILE_LIMITS.zipBytes)} 兆，文字文件最大 ${MB(BRING_IN_FILE_LIMITS.textBytes)} 兆。更大的请到网页上选。`,
      en: `The file is too big: on the phone, archives up to ${MB(BRING_IN_FILE_LIMITS.zipBytes)} MB, text files up to ${MB(BRING_IN_FILE_LIMITS.textBytes)} MB. Pick bigger files on the web.`,
    },
    unreadable_file: { zh: '这个文件读不出来，这次什么都没写。', en: 'The file could not be read. Nothing was written.' },
    web_only: {
      zh: '这种文件要到网页上带入：网页认得出 ChatGPT、Claude 导出的格式和规则文件。这次什么都没写。',
      en: 'This kind of file is brought in on the web, which reads each assistant’s export format and rules files. Nothing was written.',
    },
  } satisfies Record<BringInFileFailure, BringInFileWords>,
} as const;

/**
 * The words for a failed preview, and whether to offer the web (debt3b review MEDIUM-1). The server finding nothing in a
 * picked file is not the paste rules' 「每一行是一条记忆」: the web may read it, so it says so and offers the web.
 */
export function bringInPrepareFailure(error: unknown, from: 'text' | 'file' | null): { words: BringInFileWords; offerWeb: boolean } {
  const failure: BringInFailure = error instanceof BringInError ? error.failure : 'unavailable';
  if (from === 'file' && failure === 'nothing') return { words: BRING_IN_FILE_COPY.failure.web_only, offerWeb: true };
  return { words: BRING_IN_FAILURE_COPY[failure], offerWeb: false };
}
