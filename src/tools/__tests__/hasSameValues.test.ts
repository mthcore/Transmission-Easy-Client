import { describe, expect, it } from 'vitest';
import hasSameValues from '../hasSameValues';

describe('hasSameValues', () => {
  const known = { id: 1, name: 'a', labels: ['x', 'y'], extra: true };

  it('sees nothing new in the same values, whatever else is known', () => {
    expect(hasSameValues(known, { id: 1, labels: ['x', 'y'] })).toBe(true);
  });

  it.each([
    [{ name: 'b' }],
    [{ labels: ['x'] }],
    [{ labels: ['x', 'z'] }],
    [{ labels: undefined }],
    [{ added: 0 }],
  ])('sees what is new in %j', (report) => {
    expect(hasSameValues(known, report)).toBe(false);
  });
});
