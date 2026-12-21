import { storageGet } from './chromeStorage';
import { getLanguage, isRtl } from './i18n';

/**
 * Reflects the UI locale on <html>. The pages hardcode lang="en" and never set
 * dir, so the Hebrew locale rendered inside an LTR document: punctuation and
 * numbers landed on the wrong side of each string, and screen readers read
 * Hebrew with an English voice.
 */
export function applyLocaleDirection(): void {
  const root = document.documentElement;
  root.setAttribute('lang', getLanguage());
  root.setAttribute('dir', isRtl() ? 'rtl' : 'ltr');
}

/**
 * Applies the stored theme as early as possible, straight from storage.
 *
 * useTheme can only run once RootStore.init() has round-tripped through the
 * service worker; until then no data-theme attribute exists and the CSS falls
 * back to prefers-color-scheme, so a user whose explicit theme is the opposite
 * of their OS setting saw a wrong-theme flash on every popup/options open.
 * A direct storage read is much faster than that round trip.
 */
export default function applyStoredTheme(): void {
  storageGet<{ theme?: string }>({ theme: 'system' })
    .then(({ theme }) => {
      if (theme && theme !== 'system') {
        document.documentElement.setAttribute('data-theme', theme);
      }
    })
    .catch(() => {
      // Falls back to prefers-color-scheme, same as before
    });
}
