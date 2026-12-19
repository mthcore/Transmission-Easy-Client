/** A magnet that names a torrent; tracker or peer lists alone are no use */
const MAGNET = /magnet:\?[^\s"'<>\\]+/gi;
const NAMES_A_TORRENT = /[?&]xt(?:\.\d+)?=urn:bt[im]h:[a-z0-9]/i;

const topic = (magnet: string): string =>
  (/urn:bt[im]h:([a-z0-9]+)/i.exec(magnet)?.[1] ?? magnet).toLowerCase();

/**
 * Every different magnet in a text, a page's source included: there the '&'
 * is written as an entity, or as an escape when it sits in a script.
 */
export function findMagnets(text: string): string[] {
  const plain = text.replace(/&amp;|&#0*38;|&#x0*26;|\\u0026/gi, '&').replace(/\\u003d/gi, '=');
  const found = new Map<string, string>();
  for (const [magnet] of plain.matchAll(MAGNET)) {
    if (NAMES_A_TORRENT.test(magnet) && !found.has(topic(magnet))) found.set(topic(magnet), magnet);
  }
  return [...found.values()];
}

/** The magnet an address is, or carries: 'https://out.example/?url=magnet%3A…' */
export function magnetFromUrl(url: string): string | undefined {
  if (/^magnet:/i.test(url)) return url;
  if (!/magnet(?::|%3A)/i.test(url)) return undefined;
  const direct = findMagnets(url)[0];
  try {
    for (const value of new URL(url).searchParams.values()) {
      if (/^magnet:/i.test(value)) return findMagnets(value.replace(/\s/g, '+'))[0];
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
