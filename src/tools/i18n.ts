import { observable, observableRef, runInAction } from 'mobx';
import { storageGet } from './chromeStorage';
import getLogger from './getLogger';

const logger = getLogger('i18n');

/** The languages shipped in _locales, each under the name its speakers use */
export const LANGUAGES: Record<string, string> = {
  id: 'Bahasa Indonesia',
  cs: 'Čeština',
  da: 'Dansk',
  de: 'Deutsch',
  en: 'English',
  es: 'Español',
  fr: 'Français',
  it: 'Italiano',
  hu: 'Magyar',
  nl: 'Nederlands',
  nb: 'Norsk bokmål',
  pl: 'Polski',
  pt_BR: 'Português (Brasil)',
  ro: 'Română',
  sv: 'Svenska',
  vi: 'Tiếng Việt',
  tr: 'Türkçe',
  el: 'Ελληνικά',
  ru: 'Русский',
  uk: 'Українська',
  he: 'עברית',
  th: 'ไทย',
  zh_CN: '简体中文',
  zh_TW: '繁體中文',
};

export const isShipped = (code: string): boolean => Object.keys(LANGUAGES).includes(code);

interface Message {
  message: string;
  placeholders?: Record<string, { content: string }>;
}

/**
 * The language chosen in the settings, or none to follow the browser.
 *
 * chrome.i18n always answers in the browser's language and cannot be told
 * otherwise, so a chosen one is read from the same _locales files. Observable:
 * whatever shows a message follows a change of language by itself.
 */
const chosen = observable<{ code: string; messages: Record<string, Message> | null }>(
  { code: '', messages: null },
  { messages: observableRef }
);

/** Two changes in a row: the slower file must not win over the later choice */
let lastRequest = 0;

/** Switches to a shipped language; anything else follows the browser. Never rejects. */
export async function loadLanguage(code: string): Promise<void> {
  const request = ++lastRequest;
  if (code === chosen.code) return;

  let messages: Record<string, Message> | null = null;
  if (isShipped(code)) {
    try {
      const response = await fetch(chrome.runtime.getURL(`_locales/${code}/messages.json`));
      messages = await response.json();
    } catch (err) {
      logger.error(`loadLanguage: cannot read ${code}`, err);
    }
  }

  if (request !== lastRequest) return;
  runInAction(() => {
    chosen.code = messages ? code : '';
    chosen.messages = messages;
  });
}

/** For a page, before its first render: the config only comes after it. Never rejects. */
export async function loadStoredLanguage(): Promise<void> {
  try {
    const { language } = await storageGet<{ language?: string }>({ language: '' });
    if (language) await loadLanguage(language);
  } catch (err) {
    logger.error('loadStoredLanguage error', err);
  }
}

/** The chosen language as a BCP 47 tag; undefined lets Intl follow the browser */
export function getLocale(): string | undefined {
  return chosen.code ? chosen.code.replace('_', '-') : undefined;
}

export function getLanguage(): string {
  // eslint-disable-next-line no-restricted-syntax -- this is the wrapper
  return getLocale() ?? chrome.i18n.getUILanguage?.() ?? 'en';
}

export function isRtl(): boolean {
  if (chosen.code) return chosen.code === 'he';
  // eslint-disable-next-line no-restricted-syntax -- this is the wrapper
  return chrome.i18n.getMessage('@@bidi_dir') === 'rtl';
}

type Substitutions = string | (string | number)[];

/** $name$ stands for a placeholder, whose content names an argument: $1 to $9 */
function format({ message, placeholders }: Message, substitutions: Substitutions = []): string {
  const args = Array.isArray(substitutions) ? substitutions : [substitutions];
  const fill = (text: string) => text.replace(/\$([1-9])/g, (_, n) => String(args[n - 1] ?? ''));

  return message.replace(/\$([A-Za-z_]\w*)\$|\$[1-9]/g, (match, name?: string) =>
    name ? fill(placeholders?.[name.toLowerCase()]?.content ?? '') : fill(match)
  );
}

/** chrome.i18n.getMessage, in the chosen language. '' for an unknown key, like it */
export function getMessage(key: string, substitutions?: Substitutions): string {
  const message = chosen.messages?.[key];
  if (message) return format(message, substitutions);
  // eslint-disable-next-line no-restricted-syntax -- this is the wrapper
  return chrome.i18n.getMessage(key, substitutions);
}

const lists = new Map<string, { raw: string; list: string[] }>();

/**
 * A message holding a JSON list, such as units. What a translation lacks is
 * taken from the fallback. Parsed once per language: every size in the torrent
 * list goes through here.
 */
export function getMessageList(key: string, fallback: string[]): string[] {
  const raw = getMessage(key);
  const known = lists.get(key);
  if (known?.raw === raw) return known.list;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    parsed = [];
  }
  const items: unknown[] = Array.isArray(parsed) ? parsed : [];
  const list = fallback.map((unit, index) => {
    const item = items[index];
    return typeof item === 'string' ? item : unit;
  });
  lists.set(key, { raw, list });
  return list;
}
