import { describe, it, expect } from 'vitest';
import parseLabels from '../parseLabels';

describe('parseLabels', () => {
  it('splits on commas and trims each label', () => {
    expect(parseLabels(' films , 4k,hdr ')).toEqual(['films', '4k', 'hdr']);
  });

  it('drops a repeated label, which makes Transmission refuse them all', () => {
    expect(parseLabels('films, films, 4k')).toEqual(['films', '4k']);
  });

  it('drops blank entries instead of sending empty labels', () => {
    expect(parseLabels('films,, ,4k,')).toEqual(['films', '4k']);
  });

  it('returns nothing for an empty or blank field', () => {
    expect(parseLabels('')).toEqual([]);
    expect(parseLabels('   ')).toEqual([]);
  });
});
