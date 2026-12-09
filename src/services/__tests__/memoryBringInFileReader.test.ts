/**
 * debt3b review LOW-4: the real reader for a file picked in 带入与备份 (memoryBringInFileReader.ts), on a mocked
 * expo-file-system File: bytes, text, size before reading, the cache copy removed afterwards, and a build without the
 * module ending in 「这个文件读不出来」 instead of a crash.
 */
import { describe, expect, it, jest, beforeEach } from '@jest/globals';

const mockFiles: Record<string, { bytes: Uint8Array; text: string; size: number | null }> = {};
const mockDeleted: string[] = [];
let mockModuleMissing = false;

jest.mock('expo-file-system', () => {
  if (mockModuleMissing) throw new Error("Cannot find native module 'FileSystem'");
  class File {
    constructor(readonly uri: string) {}
    get exists() {
      return this.uri in mockFiles;
    }
    get size() {
      return mockFiles[this.uri]?.size ?? null;
    }
    async bytes() {
      if (!(this.uri in mockFiles)) throw new Error('missing');
      return mockFiles[this.uri].bytes;
    }
    async text() {
      if (!(this.uri in mockFiles)) throw new Error('missing');
      return mockFiles[this.uri].text;
    }
    delete() {
      mockDeleted.push(this.uri);
      delete mockFiles[this.uri];
    }
  }
  return { File };
});

import { phoneBringInFileReader } from '../memoryBringInFileReader';
import { BRING_IN_FILE_LIMITS, BringInFileError, bringInFileArchive } from '../memoryBringInFile';
import { storedZip, utf8 } from '../memoryBringIn';

beforeEach(() => {
  for (const key of Object.keys(mockFiles)) delete mockFiles[key];
  mockDeleted.length = 0;
  mockModuleMissing = false;
  jest.resetModules();
});

describe('the phone file reader (expo-file-system File)', () => {
  it('reads bytes and text, gives the size, and deletes the cache copy', async () => {
    const zip = storedZip([{ name: 'notes/a.md', bytes: utf8('# A\nI like tea.') }]);
    mockFiles['file:///cache/a.zip'] = { bytes: zip, text: '', size: zip.length };
    mockFiles['file:///cache/n.txt'] = { bytes: utf8('我不吃香菜。'), text: '我不吃香菜。', size: 18 };
    await expect(phoneBringInFileReader.bytes('file:///cache/a.zip')).resolves.toBe(zip);
    await expect(phoneBringInFileReader.text('file:///cache/n.txt')).resolves.toBe('我不吃香菜。');
    await expect(phoneBringInFileReader.size!('file:///cache/n.txt')).resolves.toBe(18);
    await expect(phoneBringInFileReader.size!('file:///cache/none')).resolves.toBeNull();
    await phoneBringInFileReader.discard!('file:///cache/n.txt');
    expect(mockDeleted).toEqual(['file:///cache/n.txt']);
    // a copy already gone is not deleted again and is not an error
    await expect(phoneBringInFileReader.discard!('file:///cache/n.txt')).resolves.toBeUndefined();
    expect(mockDeleted).toEqual(['file:///cache/n.txt']);
  });

  it('through bringInFileArchive: a picked text file is read, sized before reading and removed afterwards', async () => {
    mockFiles['file:///cache/n.txt'] = { bytes: utf8('我不吃香菜。'), text: '我不吃香菜。', size: 18 };
    const made = await bringInFileArchive({ name: 'n.txt', size: null, uri: 'file:///cache/n.txt' }, phoneBringInFileReader);
    expect(made.counts).toMatchObject({ kept: 1 });
    expect(mockDeleted).toEqual(['file:///cache/n.txt']);
    mockFiles['file:///cache/big.zip'] = { bytes: new Uint8Array(4), text: '', size: BRING_IN_FILE_LIMITS.zipBytes + 1 };
    await expect(bringInFileArchive({ name: 'big.zip', size: null, uri: 'file:///cache/big.zip' }, phoneBringInFileReader)).rejects.toEqual(new BringInFileError('too_big'));
    expect(mockDeleted).toEqual(['file:///cache/n.txt', 'file:///cache/big.zip']);
  });

  it('a build without expo-file-system: reading throws, and bringInFileArchive answers unreadable_file instead of crashing', async () => {
    mockModuleMissing = true;
    jest.resetModules();
    await expect(phoneBringInFileReader.bytes('file:///x')).rejects.toThrow();
    await expect(phoneBringInFileReader.text('file:///x')).rejects.toThrow();
    await expect(phoneBringInFileReader.discard!('file:///x')).resolves.toBeUndefined();
    await expect(bringInFileArchive({ name: 'x.txt', size: null, uri: 'file:///x' }, phoneBringInFileReader)).rejects.toEqual(new BringInFileError('unreadable_file'));
    await expect(bringInFileArchive({ name: 'x.zip', size: 3, uri: 'file:///x' }, phoneBringInFileReader)).rejects.toEqual(new BringInFileError('unreadable_file'));
  });
});
