import { readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { formatNumber, isInRange, parseNumber, toShown, toStored } from '../numberText';
import { NUMBERS } from '../settingKeys';
import { loadLanguage } from '../../../../tools/i18n';

/** What is typed and what is shown, whatever the language of the page */

const codeOf = (url: string) => /_locales\/(\w+)\//.exec(url)![1];
const fetchFile = vi.fn((url: string) =>
  Promise.resolve({
    json: () =>
      Promise.resolve(
        JSON.parse(readFileSync(`src/_locales/${codeOf(url)}/messages.json`, 'utf8'))
      ),
  })
);

beforeEach(() => vi.stubGlobal('fetch', fetchFile));
afterEach(async () => {
  await loadLanguage('');
  vi.unstubAllGlobals();
});

describe('parseNumber', () => {
  it.each([
    ['5', 5],
    [' 12 ', 12],
    ['2.5', 2.5],
    ['2,5', 2.5],
    ['0', 0],
    ['007', 7],
  ])('reads "%s" as %s', (text, value) => {
    expect(parseNumber(text)).toBe(value);
  });

  it.each(['', ' ', '-1', '+1', '.5', '5.', '1e3', '0x10', 'Infinity', '1 5', '1,2,3', 'abc'])(
    'refuses "%s"',
    (text) => {
      expect(parseNumber(text)).toBeNaN();
    }
  );
});

describe('formatNumber', () => {
  it('writes the decimal sign of the chosen language', async () => {
    expect(formatNumber(2.5)).toBe('2.5');
    await loadLanguage('fr');
    expect(formatNumber(2.5)).toBe('2,5');
    await loadLanguage('pt_BR');
    expect(formatNumber(2.5)).toBe('2,5');
    await loadLanguage('he');
    expect(formatNumber(2.5)).toBe('2.5');
  });

  it('is read back by parseNumber in every shipped language', async () => {
    for (const code of ['de', 'fr', 'ru', 'zh_CN', 'th', 'he', 'pt_BR']) {
      await loadLanguage(code);
      expect(parseNumber(formatNumber(1234.5))).toBe(1234.5);
    }
  });

  it('drops float noise but keeps whole numbers whole', () => {
    expect(formatNumber(0.1 + 0.2)).toBe('0.3');
    expect(formatNumber(65535)).toBe('65535');
    expect(formatNumber(1 / 3)).toBe('0.333');
  });
});

describe('units', () => {
  it('stores seconds as milliseconds and minutes as milliseconds', () => {
    expect(toStored(0.1, NUMBERS.uiUpdateInterval)).toBe(100);
    expect(toStored(2.5, NUMBERS.uiUpdateInterval)).toBe(2500);
    expect(toStored(3, NUMBERS.backgroundUpdateInterval)).toBe(180000);
    expect(toStored(1.7, NUMBERS.seedRatioLimit)).toBe(1.7);
  });

  it('shows the stored value back in its unit, never under the minimum', () => {
    expect(toShown(2500, NUMBERS.uiUpdateInterval)).toBe(2.5);
    expect(toShown(120000, NUMBERS.backgroundUpdateInterval)).toBe(2);
    // An older version could keep the background check at a second
    expect(toShown(1000, NUMBERS.backgroundUpdateInterval)).toBe(1);
    expect(toShown(0, NUMBERS.seedRatioLimit)).toBe(0);
  });

  it('round-trips every bound of every field', () => {
    for (const spec of Object.values(NUMBERS)) {
      for (const shown of [spec.min, spec.max]) {
        expect(toShown(toStored(shown, spec), spec)).toBe(shown);
      }
    }
  });
});

describe('isInRange', () => {
  it('keeps to the bounds, and to whole numbers where asked', () => {
    expect(isInRange(1, NUMBERS.port)).toBe(true);
    expect(isInRange(0, NUMBERS.port)).toBe(false);
    expect(isInRange(65536, NUMBERS.port)).toBe(false);
    expect(isInRange(1.5, NUMBERS.port)).toBe(false);
    expect(isInRange(1.5, NUMBERS.seedRatioLimit)).toBe(true);
    expect(isInRange(NaN, NUMBERS.seedRatioLimit)).toBe(false);
    expect(isInRange(0.05, NUMBERS.uiUpdateInterval)).toBe(false);
  });
});
