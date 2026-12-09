/**
 * O-16 #6: reads the file picked for 带入与备份 with expo-file-system's File (SDK 54), loaded at the tap like the picker.
 * A build without the module throws inside the `require`, which memoryBringInFile.ts turns into 「这个文件读不出来」.
 * Before reading it gives the size when the picker did not (debt3b review LOW-2), and afterwards it deletes the picker's
 * cache copy (LOW-1): what is brought in is private and should not stay in the app's cache. Nothing is logged.
 */
import type { BringInFileReader } from './memoryBringInFile';

type FileLike = { bytes: () => Promise<Uint8Array>; text: () => Promise<string>; size: number | null; exists: boolean; delete: () => void };

function fileAt(uri: string): FileLike {
  // eslint-disable-next-line @typescript-eslint/no-var-requires, global-require
  const { File } = require('expo-file-system');
  return new File(uri) as FileLike;
}

export const phoneBringInFileReader: BringInFileReader = {
  bytes: async (uri) => fileAt(uri).bytes(),
  text: async (uri) => fileAt(uri).text(),
  size: async (uri) => {
    const size = fileAt(uri).size;
    return typeof size === 'number' && Number.isFinite(size) && size >= 0 ? size : null;
  },
  discard: async (uri) => {
    try {
      const file = fileAt(uri);
      if (file.exists) file.delete();
    } catch {
      // the system clears the cache in the end; a copy that cannot be removed now is not an error for the owner
    }
  },
};
