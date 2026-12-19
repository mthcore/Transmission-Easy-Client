import { describe, expect, it } from 'vitest';
import { diskSpaceLevel } from '../diskSpace';

const LIMITS = { diskLowPercent: 5, diskCriticalPercent: 1 };

describe('diskSpaceLevel', () => {
  it.each([
    [50, undefined],
    [49, 'low'],
    [10, 'low'],
    [9, 'critical'],
    [0, 'critical'],
  ])('%i left of 1000 is %s', (available, level) => {
    expect(diskSpaceLevel(available, 1000, LIMITS)).toBe(level);
  });

  it('says nothing when the size of the disk is not known', () => {
    expect(diskSpaceLevel(1, undefined, LIMITS)).toBeUndefined();
  });

  it('never reaches a level set to 0, even on a full disk', () => {
    expect(diskSpaceLevel(0, 1000, { ...LIMITS, diskCriticalPercent: 0 })).toBe('low');
    expect(diskSpaceLevel(0, 1000, { diskLowPercent: 0, diskCriticalPercent: 0 })).toBeUndefined();
  });
});
