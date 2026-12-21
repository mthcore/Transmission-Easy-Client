import ErrorWithCode from './ErrorWithCode';
import findTorrentInPage from './findTorrentInPage';
import isPrivateHost from './isPrivateHost';
import { looksLikeTorrentBuffer } from './isTorrentData';
import { magnetFromUrl } from './magnet';
import type { PageRequest } from './pageRequest';
import { getMessage } from './i18n';

/** What the daemon is given: the bytes of a torrent, or a magnet */
export interface TorrentSource {
  blob?: Blob;
  url?: string;
}

export interface Download {
  blob: Blob;
  /** Where the redirects ended */
  finalUrl?: string;
}

export type Downloader = (
  request: PageRequest,
  /** The page the link was found on, when it is not the one on screen */
  foundOn?: string
) => Promise<Download | { magnet: string }>;

/** Pages gone through, from the link to the file */
const MAX_DEPTH = 3;
/** Requests in all: following links must not turn into crawling a site */
const MAX_REQUESTS = 6;

const codeOf = (err: unknown): string => (err as { code?: string } | undefined)?.code ?? '';

/**
 * Follows a link to its torrent, through the pages sites put in between.
 *
 * The address says nothing: 'download.php?id=1' can be a torrent and
 * 'x.torrent' a login page. Only the bytes count.
 */
export default async function resolveTorrent(
  request: PageRequest,
  download: Downloader
): Promise<TorrentSource> {
  let requests = 0;
  const visited = new Set<string>();

  const follow = async (
    current: PageRequest,
    depth: number,
    foundOn?: string
  ): Promise<TorrentSource> => {
    const magnet = magnetFromUrl(current.url);
    if (magnet) return { url: magnet };

    requests++;
    visited.add(current.url);
    const result = await download(current, foundOn);
    if ('magnet' in result) return { url: result.magnet };
    const buffer = await result.blob.arrayBuffer();
    if (looksLikeTorrentBuffer(buffer)) return { blob: result.blob };

    const pageUrl = result.finalUrl || current.url;
    const found = findTorrentInPage(new TextDecoder().decode(buffer), pageUrl);
    let failure: unknown;
    if (depth < MAX_DEPTH) {
      for (const link of found.links) {
        if (requests >= MAX_REQUESTS || visited.has(link)) continue;
        // A public page must not point this at the local network
        if (isPrivateHost(new URL(link).hostname) && !isPrivateHost(new URL(pageUrl).hostname)) {
          continue;
        }
        try {
          return await follow({ url: link }, depth + 1, pageUrl);
        } catch (err) {
          failure ??= err;
        }
      }
    }
    if (found.magnet) return { url: found.magnet };
    // The link chosen among several said why it failed: a login, a refusal
    if (failure && codeOf(failure) !== 'NOT_A_TORRENT') throw failure;
    if (found.several) throw new ErrorWithCode('Several torrents', 'SEVERAL_TORRENTS');
    throw found.login
      ? new ErrorWithCode('Login page', 'LOGIN_NEEDED')
      : new ErrorWithCode('Not a torrent', 'NOT_A_TORRENT');
  };

  return follow(request, 0);
}

const MESSAGES: Record<string, string> = {
  FILE_SIZE_EXCEEDED: 'fileSizeError',
  PRIVATE_REDIRECT: 'privateRedirect',
  LINK_IS_NOT_SUPPORTED: 'notATorrentFile',
  NOT_A_TORRENT: 'notATorrentFile',
  SEVERAL_TORRENTS: 'severalTorrents',
  LOGIN_NEEDED: 'torrentLoginNeeded',
  NO_TORRENT_CAPTURED: 'noTorrentCaptured',
  NO_TARGET: 'reloadPageFirst',
};

/** True when the site answered, and what it said was not a torrent */
export const isNotTorrentAnswer = (err: unknown): boolean =>
  ['NOT_A_TORRENT', 'SEVERAL_TORRENTS', 'LOGIN_NEEDED'].includes(codeOf(err));

export function describeTorrentError(err: unknown): string {
  const key = MESSAGES[codeOf(err)];
  if (key) return getMessage(key);
  const message = (err as Error | undefined)?.message ?? '';
  // 429 and 503 are what anti-robot checks answer, besides 403
  const status = /^(401|403|429|503):/.exec(message)?.[1];
  if (status) return getMessage('torrentRefused', [status]);
  return message || getMessage('unexpectedError');
}
