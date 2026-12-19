import { describe, it, expect } from 'vitest';
import normalizeFolderPath from '../normalizeFolderPath';

describe('normalizeFolderPath', () => {
  it.each([
    [' /data/x ', '/data/x'],
    ['/data/x//', '/data/x'],
    ['C:\\data\\', 'C:\\data'],
    // 'C:' is the current directory on that drive, another place than its root
    ['C:\\', 'C:\\'],
    ['/', '/'],
    ['//', '//'],
    ['', ''],
  ])('turns "%s" into "%s"', (input, expected) => {
    expect(normalizeFolderPath(input)).toBe(expected);
  });
});
