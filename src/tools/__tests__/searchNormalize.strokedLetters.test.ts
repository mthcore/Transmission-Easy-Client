import { describe, it, expect } from 'vitest';
import searchNormalize from '../searchNormalize';

/**
 * The search is meant to see past diacritics "like the name sort". NFD only
 * splits letters whose mark is a combining character; letters drawn with a
 * stroke or a slash (ł, ø, đ, ħ) have no decomposition, so they stay as they
 * are and a plain-letter query misses them. The collator of the sort, with
 * sensitivity 'base', does treat them as their plain letter.
 */

const collator = new Intl.Collator(undefined, { sensitivity: 'base' });
const finds = (name: string, query: string) =>
  searchNormalize(name).includes(searchNormalize(query));

describe('searchNormalize — letters with a stroke', () => {
  it('the sort already takes them for the plain letter', () => {
    expect(collator.compare('Łódź', 'Lodz')).toBe(0);
    expect(collator.compare('Øresund', 'Oresund')).toBe(0);
  });

  it('finds Polish ł from l', () => {
    expect(finds('Łódź 2019', 'lodz')).toBe(true);
  });

  it('finds Danish and Norwegian ø from o', () => {
    expect(finds('Øresund S01', 'oresund')).toBe(true);
  });

  it('finds Vietnamese and Croatian đ from d', () => {
    expect(finds('Đà Nẵng', 'da nang')).toBe(true);
  });
});
