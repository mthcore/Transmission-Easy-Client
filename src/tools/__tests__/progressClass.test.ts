import { describe, it, expect } from 'vitest';
import progressClass from '../progressClass';

const torrent = (state = {}) => ({
  hasError: false,
  isSeeding: false,
  isCompleted: false,
  isChecking: false,
  ...state,
});

describe('progressClass', () => {
  it('tells an error before anything else', () => {
    expect(progressClass(torrent({ hasError: true, isSeeding: true }))).toBe('error');
  });

  it('tells seeding, complete and in progress apart', () => {
    expect(progressClass(torrent({ isSeeding: true, isCompleted: true }))).toBe('seeding');
    expect(progressClass(torrent({ isCompleted: true }))).toBe('complete');
    expect(progressClass(torrent())).toBe('downloading');
  });

  it('does not call a torrent complete while it is being checked', () => {
    expect(progressClass(torrent({ isCompleted: true, isChecking: true }))).toBe('downloading');
  });
});
