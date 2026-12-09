/**
 * Words for the phone's 带入与备份 page (A6, IOS-5). They say what the web page `/agents/:id/portability` does, taken from
 * its own copy (`frontend/components/workbench/v7/StudioBringMemory.tsx`): sources, copy-and-paste, a preview in which the
 * owner ticks what goes in, and an undo. Pure data, no React Native import.
 */
export type ImportCopy = { zh: string; en: string };

export const MY_IMPORT_STEPS: readonly ImportCopy[] = [
  {
    zh: '选一个来源：ChatGPT、Claude、Gemini，或 Cursor、Claude Code 这类工具的规则文件，也可以是另一个 Agent 导出的包。',
    en: 'Pick a source: ChatGPT, Claude, Gemini, the rule files of tools such as Cursor or Claude Code, or a package exported from another Agent.',
  },
  {
    zh: '把它记住的你复制出来，粘贴进去，或把导出的文件拖进去。',
    en: 'Copy what it remembers about you and paste it in, or drop in the exported file.',
  },
  {
    zh: '看预览，勾选要写入的条目，确认后才写入。',
    en: 'Look at the preview, tick what should go in, and it is written only after you confirm.',
  },
];

export const MY_IMPORT_PROMISES: readonly ImportCopy[] = [
  {
    zh: 'ChatGPT 和 Claude 没有开放账号授权，所以不用登录它们，复制粘贴就行。',
    en: 'ChatGPT and Claude do not offer account sign-in for this, so you do not sign in to them. Copy and paste is enough.',
  },
  {
    zh: '没有你的确认不会写入任何东西；看起来像密钥的内容不会被写入。',
    en: 'Nothing is written without your confirmation, and anything that looks like a key is never written.',
  },
  {
    zh: '带入之后可以在网页上撤回。',
    en: 'After bringing it over, you can undo it on the web.',
  },
];

/**
 * O-16 #6 (1.5.4): a file can be picked on the phone in the card above (MyImportPasteCard, memoryBringInFile.ts). The
 * web page reads more kinds of file (each assistant's export format, rules files) and bigger ones, so it stays one tap
 * away, with the same preview and ticks.
 */
export const MY_IMPORT_FILE_ON_WEB: ImportCopy = {
  zh: '手机上认不出的文件（比如 ChatGPT、Claude 导出的格式，规则文件，或太大的文件）可以到网页上选：网页认得更全，一样先看预览、勾选，确认后才写入。',
  en: 'Files the phone cannot read (such as ChatGPT or Claude export formats, rules files, or very big files) can be picked on the web: it reads more kinds, and still shows the preview and ticks and writes only after you confirm.',
};
export const MY_IMPORT_FILE_WEB_BUTTON: ImportCopy = { zh: '到网页上选文件带入', en: 'Bring in a file on the web' };

/**
 * fix7 F-13: with the memory center's 「带进来的」 on the phone (EXPO_PUBLIC_MEMORY_BROUGHT_IN=1), one item can be deleted
 * right there, so the last promise says so; without it, as before.
 */
export const MY_IMPORT_UNDO_ON_PHONE: ImportCopy = {
  zh: '带入之后可以在记忆中心删掉其中一条，也可以在网页上撤回整次带入。',
  en: 'After bringing it over, you can delete one item in the memory center, or undo the whole bring on the web.',
};

export function myImportPromises(broughtInOnPhone: boolean): readonly ImportCopy[] {
  return broughtInOnPhone ? [...MY_IMPORT_PROMISES.slice(0, -1), MY_IMPORT_UNDO_ON_PHONE] : MY_IMPORT_PROMISES;
}
