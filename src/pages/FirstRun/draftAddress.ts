import { storageGet, storageRemove, storageSet } from '../../tools/chromeStorage';

const KEY = 'setupAddress';

/** Kept until the browser closes. Losing it only costs typing it again. */
const forgive = (action: () => Promise<void>): void => {
  if (chrome.storage.session) action().catch(() => {});
};

export const saveDraft = (address: string): void =>
  forgive(() => storageSet({ [KEY]: address }, 'session'));

export const clearDraft = (): void => forgive(() => storageRemove(KEY, 'session'));

export async function readDraft(): Promise<string> {
  if (!chrome.storage.session) return '';
  try {
    const stored = await storageGet<{ [KEY]?: string }>(KEY, 'session');
    return stored[KEY] ?? '';
  } catch {
    return '';
  }
}
