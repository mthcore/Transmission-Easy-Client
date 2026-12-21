import { describe, it, expect } from 'vitest';
import { badgeToHex, hexToBadge } from '../badgeColor';

describe('badge colour', () => {
  it('reads the stored channels', () => {
    expect(badgeToHex('217,30,53,0.4')).toBe('#d91e35');
  });

  it('reads a malformed colour as black rather than as NaN', () => {
    expect(badgeToHex('nonsense')).toBe('#000000');
    expect(badgeToHex('300,-5,10')).toBe('#ff000a');
  });

  it('keeps the stored alpha, which the input cannot edit', () => {
    expect(hexToBadge('#d91e35', '0,0,0,0.40')).toBe('217,30,53,0.4');
    expect(hexToBadge('#d91e35', '0,0,0,0')).toBe('217,30,53,0');
  });

  it('is opaque when the stored colour carries no alpha', () => {
    expect(hexToBadge('#d91e35', '0,0,0')).toBe('217,30,53,1');
  });
});
