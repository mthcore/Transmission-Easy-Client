/**
 * Finds, around what was right-clicked, the button that downloads the torrent.
 *
 * On a site built by scripts, the title of a torrent leads to a page that holds
 * no address at all: the only way to the file is a button, often on the very
 * row of that title. Nothing here is about one site in particular: a button is
 * known by what it says, and taken only when it is the only one around.
 */

const CONTROL_SELECTOR = 'a[href],button,[role="button"],input[type="button"],input[type="submit"]';

// The verb has to come first: 'Download margin: 20 GB' says it too, and is not
// a button that downloads. The languages are those of the extension, and of the
// sites people use it on.
const DOWNLOAD_WORDS = [
  'download',
  'télécharger',
  'telecharger',
  'descargar',
  'baixar',
  'transferir',
  'scarica',
  'herunterladen',
  'pobierz',
  'скачать',
  'завантажити',
  'изтегли',
  'stáhnout',
  'stiahnuť',
  'letöltés',
  'descarcă',
  'descărcare',
  'ladda ner',
  'last ned',
  'lataa',
  'indir',
  'i̇ndir',
  'unduh',
  'tải',
  'preuzmi',
  'λήψη',
  '下载',
  '下載',
  'ダウンロード',
  '다운로드',
  'הורד',
  'הורדה',
  'تحميل',
  'تنزيل',
  'dl',
  'torrent',
];
const saysDownload = (label: string): boolean => {
  const text = label.toLowerCase();
  return DOWNLOAD_WORDS.some(
    (word) => text.startsWith(word) && !/^[\p{L}\p{N}]/u.test(text.slice(word.length))
  );
};
/** Offered next to the torrent, and not it */
const OTHER_FILES = new Set([
  'nfo',
  'srt',
  'subtitle',
  'subtitles',
  'titre',
  'titres',
  'media',
  'mediainfo',
  'app',
  'apps',
  'application',
  'client',
  'clients',
  'software',
  'vpn',
  'zip',
  'csv',
  'pdf',
  'image',
  'images',
  'screenshot',
  'screenshots',
  'all',
  'tout',
  'manager',
]);
const saysOtherFile = (label: string): boolean =>
  label
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .some((word) => OTHER_FILES.has(word));
const MAX_LABEL = 60;

/** What the control is called, starting with what it is called for a screen reader */
function labelsOf(control: Element): string[] {
  const image = control.querySelector('img[alt]');
  return [
    control.getAttribute('aria-label'),
    control.getAttribute('title'),
    control.textContent,
    (control as HTMLInputElement).value,
    image?.getAttribute('alt'),
    image?.getAttribute('title'),
  ]
    .filter((label): label is string => typeof label === 'string')
    .map((label) => label.replace(/^[^\p{L}\p{N}]+/u, '').trim())
    .filter((label) => label !== '' && label.length <= MAX_LABEL);
}

const isUsable = (control: Element): boolean =>
  !(control as HTMLButtonElement).disabled &&
  control.getAttribute('aria-disabled') !== 'true' &&
  // Missing in older browsers; pages keep a hidden copy for small screens
  (control.checkVisibility?.({ visibilityProperty: true }) ?? true);

function downloadsIn(root: Element, except: Element): HTMLElement[] {
  const found = [...root.querySelectorAll<HTMLElement>(CONTROL_SELECTOR)].filter((control) => {
    const { href } = control as HTMLAnchorElement;
    if (control === except || href === '') return false;
    if (href !== undefined && href === (except as HTMLAnchorElement).href) return false;
    const labels = labelsOf(control);
    return labels.some(saysDownload) && !labels.some(saysOtherFile) && isUsable(control);
  });
  // A button in a link says the same as the link: the button is the control
  return found.filter(
    (control) => !found.some((other) => other !== control && control.contains(other))
  );
}

const DOWNLOAD_ADDRESS = /(?:^|[^a-z])(?:download|dl)(?:[^a-z]|$)/i;

/**
 * True for a link whose click downloads, false for one that opens a page: on a
 * site built by scripts, clicking the latter would take the user away.
 */
export function isDownloadLink(link: HTMLAnchorElement): boolean {
  if (link.matches('[onclick],[download],[role="button"]')) return true;
  const { pathname, search } = link;
  if (/\.torrent$/i.test(pathname) || DOWNLOAD_ADDRESS.test(pathname + search)) return true;
  return labelsOf(link).some(saysDownload);
}

/** What the addresses of two torrents of one list have in common, and what tells them apart */
function addressOf(link: Element): { kind: string; page: string } | null {
  try {
    const { origin, pathname, search } = new URL((link as HTMLAnchorElement).href);
    const kind = search ? `${pathname}?` : pathname.slice(0, pathname.lastIndexOf('/') + 1);
    return { kind: origin + kind, page: origin + pathname + search };
  } catch {
    return null;
  }
}

/**
 * True once `around` holds more than one torrent: links of the same kind, as the
 * one that was chosen or, when a text was, as one another.
 */
function isList(around: Element, chosen: Element, buttons: Element[]): boolean {
  const reference = chosen.matches('a[href]') ? addressOf(chosen) : null;
  const pages = new Map<string, string>(reference ? [[reference.kind, reference.page]] : []);
  return [...around.querySelectorAll('a[href]')].some((link) => {
    const address = buttons.includes(link) ? null : addressOf(link);
    if (!address) return false;
    const known = pages.get(address.kind);
    if (known === undefined && !reference) pages.set(address.kind, address.page);
    return known !== undefined && known !== address.page;
  });
}

/**
 * The one download button that goes with an element, or null when there is none
 * or when which one is anybody's guess: adding another torrent than the one
 * chosen is worse than adding none.
 */
export default function findDownloadControl(chosen: Element): HTMLElement | null {
  for (let around: Element | null = chosen; around; around = around.parentElement) {
    const found = downloadsIn(around, chosen);
    // Past the row of this torrent, the buttons are those of the others
    if (isList(around, chosen, found)) return null;
    if (found.length) return found.length === 1 ? found[0] : null;
  }
  return null;
}
