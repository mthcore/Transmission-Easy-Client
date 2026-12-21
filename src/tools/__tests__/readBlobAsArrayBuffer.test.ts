import { describe, it, expect, vi, afterEach } from 'vitest';
import readBlobAsArrayBuffer from '../readBlobAsArrayBuffer';

/**
 * The last step before a captured or downloaded torrent goes to the daemon as
 * base64: the bytes must come through untouched (a torrent is binary, and one
 * changed byte breaks its info hash), and a failed read must reject rather than
 * leave the add hanging forever.
 */

afterEach(() => {
  vi.restoreAllMocks();
});

describe('readBlobAsArrayBuffer', () => {
  it('returns every byte of the blob unchanged, binary included', async () => {
    const bytes = new Uint8Array(256).map((_, i) => i);
    const buffer = await readBlobAsArrayBuffer(new Blob([bytes]));
    expect(new Uint8Array(buffer)).toEqual(bytes);
  });

  it('reads an empty blob as an empty buffer', async () => {
    const buffer = await readBlobAsArrayBuffer(new Blob([]));
    expect(buffer.byteLength).toBe(0);
  });

  it('rejects with the reader error when the read fails', async () => {
    const failure = new DOMException('A requested file could not be read', 'NotReadableError');
    vi.spyOn(FileReader.prototype, 'readAsArrayBuffer').mockImplementation(function (
      this: FileReader
    ) {
      Object.defineProperty(this, 'error', { value: failure });
      setTimeout(() => this.onerror?.(new ProgressEvent('error') as ProgressEvent<FileReader>), 0);
    });

    await expect(readBlobAsArrayBuffer(new Blob(['x']))).rejects.toBe(failure);
  });
});
