/**
 * Case- and diacritic-insensitive normalization for the search filter, so
 * typing "amelie" finds "Amélie" — matching how the name SORT already treats
 * accented letters (its collator uses sensitivity: 'base'). NFD splits each
 * accented letter into base + combining mark; the marks are then dropped.
 */
// Letters drawn with a stroke or joined: no mark to drop, the sort reads them
// as their base letters all the same
const PLAIN: Record<string, string> = {
  ł: 'l',
  ø: 'o',
  đ: 'd',
  ð: 'd',
  ħ: 'h',
  ŧ: 't',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ı: 'i',
};

function searchNormalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[łøđðħŧßæœı]/g, (letter) => PLAIN[letter]);
}

export default searchNormalize;
