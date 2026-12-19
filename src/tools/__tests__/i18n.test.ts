import { readdirSync, readFileSync } from 'node:fs';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { autorun } from 'mobx';

const storageGet = vi.hoisted(() => vi.fn());
vi.mock('../chromeStorage', () => ({ storageGet, storageSet: vi.fn() }));

import {
  LANGUAGES,
  getLanguage,
  getLocale,
  getMessage,
  getMessageList,
  isRtl,
  loadLanguage,
  loadStoredLanguage,
} from '../i18n';

/**
 * chrome.i18n cannot be told which language to answer in, so a chosen one is
 * read from the packaged files. These are the real files: what they hold has to
 * come out the way the browser would have given it.
 */

const codes = readdirSync('src/_locales');
const read = (code: string) =>
  JSON.parse(readFileSync(`src/_locales/${code}/messages.json`, 'utf8'));
const codeOf = (url: string) => /_locales\/(\w+)\//.exec(url)![1];

const fetchFile = vi.fn((url: string) =>
  Promise.resolve({ json: () => Promise.resolve(read(codeOf(url))) })
);

beforeEach(() => {
  fetchFile.mockClear();
  vi.stubGlobal('fetch', fetchFile);
});

afterEach(async () => {
  await loadLanguage('');
  vi.unstubAllGlobals();
});

describe('i18n — without a choice', () => {
  it('leaves everything to the browser', async () => {
    await loadLanguage('');

    expect(fetchFile).not.toHaveBeenCalled();
    expect(getMessage('save')).toBe('save'); // what the chrome mock answers
    expect(getLocale()).toBeUndefined();
    expect(getLanguage()).toBe('en');
  });
});

describe('i18n — with one', () => {
  it('offers exactly the languages that are shipped', () => {
    expect(Object.keys(LANGUAGES).sort()).toEqual([...codes].sort());
  });

  it('answers in it', async () => {
    await loadLanguage('pt_BR');

    expect(getMessage('language')).toBe('Idioma');
    expect(getLocale()).toBe('pt-BR');
    expect(isRtl()).toBe(false);
  });

  it('knows Hebrew is read from the right', async () => {
    await loadLanguage('he');
    expect(isRtl()).toBe(true);
  });

  it.each(codes)('fills every placeholder of %s', async (code) => {
    await loadLanguage(code);
    const args = ['<1>', '<2>', '<3>', '<4>', '<5>'];

    for (const key of Object.keys(read(code))) {
      expect(getMessage(key, args), key).not.toMatch(/\$\w/);
    }
  });

  it('puts the arguments where the message names them, as they are', async () => {
    await loadLanguage('en');

    // An argument that looks like a placeholder is the user's text, not ours
    expect(getMessage('torrentErrorSave', ['/a/$1', 'denied', '13'])).toBe(
      "Couldn't save '/a/$1': denied (13)"
    );
    expect(getMessage('settingsChangedCount', '3')).toContain('3');
  });

  it('answers nothing for an unknown key, like chrome.i18n', async () => {
    await loadLanguage('fr');
    expect(getMessage('doesNotExist')).toBe('');
  });

  it('tells whatever shows a message', async () => {
    const seen: string[] = [];
    const dispose = autorun(() => seen.push(getMessage('language')));
    await loadLanguage('fr');
    await loadLanguage('de');
    dispose();

    expect(seen).toEqual(['language', 'Langue', 'Sprache']);
  });

  it('keeps the later of two choices, whichever file comes first', async () => {
    let release!: () => void;
    const slow = new Promise<void>((resolve) => (release = resolve));
    fetchFile.mockImplementationOnce((url) =>
      slow.then(() => ({ json: () => Promise.resolve(read(codeOf(url))) }))
    );
    const first = loadLanguage('fr');
    await loadLanguage('de');
    release();
    await first;

    expect(getMessage('language')).toBe('Sprache');
  });

  it.each([
    ['a language that is not shipped', () => loadLanguage('xx')],
    ['a name every object has', () => loadLanguage('constructor')],
    [
      'a file that cannot be read',
      () => {
        fetchFile.mockRejectedValueOnce(new Error('gone'));
        return loadLanguage('fr');
      },
    ],
  ])('falls back to the browser for %s', async (_name, load) => {
    await load();
    expect(getMessage('language')).toBe('language');
  });
});

describe('i18n — before the first render', () => {
  it('reads the choice from storage', async () => {
    storageGet.mockResolvedValue({ language: 'fr' });
    await loadStoredLanguage();
    expect(getMessage('language')).toBe('Langue');
  });

  it('never keeps the page from opening', async () => {
    storageGet.mockRejectedValue(new Error('storage unavailable'));
    await expect(loadStoredLanguage()).resolves.toBeUndefined();
  });
});

describe('getMessageList', () => {
  it('follows the language', async () => {
    const fallback = ['w', 'd', 'h', 'm', 's'];
    await loadLanguage('fr');
    const french = getMessageList('timeOutList', fallback);
    expect(french).toEqual(JSON.parse(read('fr').timeOutList.message));
    expect(getMessageList('timeOutList', fallback)).toBe(french);

    await loadLanguage('ru');
    expect(getMessageList('timeOutList', fallback)).not.toEqual(french);
  });

  it('fills what is missing or unreadable from the fallback', () => {
    expect(getMessageList('save', ['a', 'b'])).toEqual(['a', 'b']);
    const spy = vi.spyOn(chrome.i18n, 'getMessage').mockReturnValue('["x", 3]');
    expect(getMessageList('short', ['a', 'b', 'c'])).toEqual(['x', 'b', 'c']);
    spy.mockRestore();
  });
});
