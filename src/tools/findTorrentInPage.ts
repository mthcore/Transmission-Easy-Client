import { findMagnets } from './magnet';

/**
 * What to try next when a link answered with a web page instead of a torrent:
 * a "your download will start" page, or the page that describes the torrent.
 *
 * Read as text: a service worker has no DOM. Nothing found here is trusted, a
 * link is only kept once its bytes turn out to be a torrent.
 */
export interface PageFindings {
  /** Most likely first */
  links: string[];
  magnet?: string;
  /** The page offers several torrents and nothing says which one was meant */
  several: boolean;
  login: boolean;
}

const MAX_PAGE_LENGTH = 2 * 1024 * 1024;
/** Longer than any real one */
const MAX_TAG_LENGTH = 8000;
const ATTRIBUTE = /(?<![a-z-])([a-z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/gi;
const SCRIPT_REDIRECT =
  /(?:location(?:\.href)?\s*=|location\.(?:replace|assign)\s*\(|window\.open\s*\()\s*(["'])(.{1,2000}?)\1/gi;
const DOWNLOAD = /download|(?:^|[/_.=-])(?:dl|get)(?:[/_.&?-]|$)/i;

const decodeEntities = (text: string): string =>
  text
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d{1,7});/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&quot;/gi, '"')
    .replace(/&amp;/gi, '&');

/**
 * The tags worth reading, in one pass: the page is not trusted, and a regular
 * expression over whole tags could be made to run for minutes.
 */
function* readTags(html: string): Generator<[tag: string, attributes: string]> {
  const start = /<(a|meta|base)\s/gi;
  const stop = /["'>]/g;
  for (let opening = start.exec(html); opening; opening = start.exec(html)) {
    const from = start.lastIndex;
    let end = from;
    for (;;) {
      stop.lastIndex = end;
      const found = stop.exec(html);
      if (!found) return;
      end = found.index;
      if (found[0] === '>') break;
      // A '>' inside quotes does not end the tag
      end = html.indexOf(found[0], end + 1) + 1;
      if (!end) return;
    }
    start.lastIndex = end;
    if (end - from <= MAX_TAG_LENGTH) yield [opening[1].toLowerCase(), html.slice(from, end)];
  }
}

function readAttributes(text: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  for (const [, name, double, single, bare] of text.matchAll(ATTRIBUTE)) {
    attributes[name.toLowerCase()] ??= decodeEntities(double ?? single ?? bare ?? '').trim();
  }
  return attributes;
}

/** Ids and hashes of an address: what a page and its download link share */
const idsOf = (url: URL): string[] =>
  (url.pathname + url.search).match(/[0-9a-f]{32,}|\d+/gi)?.map((id) => id.toLowerCase()) ?? [];

const isTorrentFile = (url: URL): boolean =>
  /\.torrent$/i.test(url.pathname) ||
  [...url.searchParams.values()].some((value) => /\.torrent$/i.test(value));

/** One link per torrent: mirrors of one file carry the same hash */
function distinct(urls: URL[]): URL[] {
  const seen = new Map<string, URL>();
  for (const url of urls) {
    const key = /[0-9a-f]{40}/i.exec(url.href)?.[0].toLowerCase() ?? url.href;
    if (!seen.has(key)) seen.set(key, url);
  }
  return [...seen.values()];
}

export default function findTorrentInPage(source: string, pageUrl: string): PageFindings {
  // The expressions below are bounded, and so is the page
  // nosemgrep
  const html = source.slice(0, MAX_PAGE_LENGTH);
  const page = new URL(pageUrl);
  let base = pageUrl;
  const redirects: URL[] = [];
  const files: URL[] = [];
  const downloads: URL[] = [];

  const resolve = (href: string): URL | undefined => {
    try {
      const url = new URL(href, base);
      url.hash = '';
      return /^https?:$/.test(url.protocol) && url.href !== page.href ? url : undefined;
    } catch {
      return undefined;
    }
  };

  for (const [tag, text] of readTags(html)) {
    const attributes = readAttributes(text);
    if (tag === 'base') {
      base = (attributes.href && resolve(attributes.href)?.href) || base;
    } else if (tag === 'meta') {
      if (!/^refresh$/i.test(attributes['http-equiv'] ?? '')) continue;
      const target = /url\s*=\s*['"]?([^'"]+)/i.exec(attributes.content ?? '')?.[1];
      const url = target && resolve(target);
      if (url) redirects.push(url);
    } else if (attributes.href) {
      const url = resolve(attributes.href);
      if (!url) continue;
      if (
        isTorrentFile(url) ||
        /bittorrent/i.test(attributes.type ?? '') ||
        /\.torrent$/i.test(attributes.download ?? '')
      ) {
        files.push(url);
      } else if (url.host === page.host && DOWNLOAD.test(url.pathname + url.search)) {
        if (idsOf(url).length) downloads.push(url);
      }
    }
  }

  for (const [, , target] of html.matchAll(SCRIPT_REDIRECT)) {
    const url = resolve(decodeEntities(target.replace(/\\\//g, '/').replace(/\\u0026/gi, '&')));
    if (url && (isTorrentFile(url) || DOWNLOAD.test(url.pathname + url.search))) {
      redirects.push(url);
    }
  }

  const pageIds = new Set(idsOf(page));
  // The only one, or else the only one about the same thing as the page
  const pick = (urls: URL[]): URL[] => {
    const all = distinct(urls);
    if (all.length < 2) return all;
    const same = all.filter((url) => idsOf(url).some((id) => pageIds.has(id)));
    return same.length === 1 ? same : [];
  };

  const magnets = findMagnets(html);
  const links = [...redirects.slice(0, 1), ...pick(files), ...pick(downloads)];
  return {
    links: [...new Set(links.map((url) => url.href))],
    magnet: magnets.length === 1 ? magnets[0] : undefined,
    several: magnets.length > 1 || distinct(files).length > 1,
    login: /<input\b[^>]{0,500}\btype\s*=\s*["']?password/i.test(html),
  };
}
