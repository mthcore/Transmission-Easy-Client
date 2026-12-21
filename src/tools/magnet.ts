/** A magnet that names a torrent; tracker or peer lists alone are no use */
const MAGNET = /magnet:\?[^\s"'<>\\]+/gi;
const NAMES_A_TORRENT = /[?&]xt(?:\.\d+)?=urn:bt[im]h:[a-z0-9]/i;

/**
 * What tells two magnets apart: the v1 hash when there is one, so that a
 * hybrid magnet, which carries both, is the same torrent as its v1 form
 */
const topic = (magnet: string): string =>
  (
    /urn:btih:([a-z0-9]+)/i.exec(magnet)?.[1] ??
    /urn:btmh:([a-z0-9]+)/i.exec(magnet)?.[1] ??
    magnet
  ).toLowerCase();

const withoutPunctuation = (text: string): string => {
  let end = text.length;
  while (end > 0 && '.,;:!?'.includes(text[end - 1])) end--;
  return text.slice(0, end);
};

/**
 * As the daemon reads it: it knows 'magnet:?' and 'xt=urn:btih:' in small
 * letters only. And without what closes the sentence the magnet was written
 * in: "(magnet:?…)." left a hash two characters too long.
 */
function tidy(magnet: string): string {
  let tidied = withoutPunctuation(
    magnet
      .replace(/^magnet:/i, 'magnet:')
      .replace(
        /([?&])xt(\.\d+)?=urn:bt([im])h:/gi,
        (_, sep: string, n: string | undefined, kind: string) =>
          `${sep}xt${n ?? ''}=urn:bt${kind.toLowerCase()}h:`
      )
  );
  for (const [open, close] of ['()', '[]']) {
    const count = (c: string) => tidied.split(c).length - 1;
    while (tidied.endsWith(close) && count(close) > count(open)) tidied = tidied.slice(0, -1);
  }
  return withoutPunctuation(tidied);
}

/**
 * Every different magnet in a text, a page's source included: there the '&'
 * is written as an entity, or as an escape when it sits in a script.
 */
export function findMagnets(text: string): string[] {
  const plain = text
    .replace(/&amp;|&#0*38;|&#x0*26;|\\u0026/gi, '&')
    .replace(/\\u003d/gi, '=')
    // JSON may escape the slashes of the trackers: "udp:\/\/tracker…"
    .replace(/\\\//g, '/');
  const found = new Map<string, string>();
  for (const [match] of plain.matchAll(MAGNET)) {
    const magnet = tidy(match);
    if (NAMES_A_TORRENT.test(magnet) && !found.has(topic(magnet))) found.set(topic(magnet), magnet);
  }
  return [...found.values()];
}

/** The magnet an address is, or carries: 'https://out.example/?url=magnet%3A…' */
export function magnetFromUrl(url: string): string | undefined {
  if (/^magnet:/i.test(url)) return findMagnets(url)[0] ?? url;
  if (!/magnet(?::|%3A)/i.test(url)) return undefined;
  const direct = findMagnets(url)[0];
  try {
    for (const value of new URL(url).searchParams.values()) {
      if (!/^magnet:/i.test(value)) continue;
      const carried = findMagnets(value.replace(/\s/g, '+'))[0];
      // Not encoded, the magnet's own '&' cut it into several parameters
      return direct && carried && direct.startsWith(carried) ? direct : carried;
    }
    return direct ?? findMagnets(decodeURIComponent(url))[0];
  } catch {
    return direct;
  }
}

/** What a piece of selected or typed text points to: magnets, a hash, or links */
export function findTorrentLinksInText(text: string): string[] {
  const magnets = findMagnets(text);
  if (magnets.length) return magnets;
  const hashes = text.match(/\b[0-9a-f]{40}\b/gi) ?? [];
  const links = text.match(/\bhttps?:\/\/[^\s"'<>]+/gi) ?? [];
  // A hash inside an address belongs to the address
  if (links.length) return [...new Set(links)];
  return [...new Set(hashes.map((hash) => `magnet:?xt=urn:btih:${hash.toLowerCase()}`))];
}
