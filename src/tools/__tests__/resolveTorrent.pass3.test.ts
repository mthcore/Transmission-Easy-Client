import { describe, expect, it, vi } from 'vitest';
import ErrorWithCode from '../ErrorWithCode';
import resolveTorrent, { describeTorrentError, type Downloader } from '../resolveTorrent';
import { looksLikeTorrent } from '../isTorrentData';
import findTorrentInPage from '../findTorrentInPage';

const TORRENT = 'd8:announce9:http://a/4:infod6:lengthi1e4:name1:aee';
const encode = (text: string) => new TextEncoder().encode(text);

const site = (pages: Record<string, string | Error>) =>
  vi.fn<Downloader>(async ({ url }) => {
    const page = pages[url] ?? '';
    if (page instanceof Error) throw page;
    return { blob: new Blob([page]), finalUrl: url };
  });

describe('looksLikeTorrent — what the bytes say', () => {
  it('takes a torrent after blank lines', () => {
    expect(looksLikeTorrent(encode(`\r\n\t ${TORRENT}`))).toBe(true);
  });

  it('refuses an HTML error page, JSON, and an empty answer', () => {
    expect(looksLikeTorrent(encode('<!doctype html><title>404</title>'))).toBe(false);
    expect(looksLikeTorrent(encode('{"error":"not found"}'))).toBe(false);
    expect(looksLikeTorrent(new Uint8Array())).toBe(false);
  });

  it('refuses a gzip stream the server did not mark as encoded', () => {
    expect(looksLikeTorrent(new Uint8Array([0x1f, 0x8b, 0x08, 0x00]))).toBe(false);
  });

  it('refuses a dictionary with no info in it', () => {
    expect(looksLikeTorrent(encode('d8:announce9:http://a/e'))).toBe(false);
  });
});

describe('resolveTorrent — following links', () => {
  it('stops at a redirect to a magnet the downloader saw', async () => {
    const download = vi.fn<Downloader>(async () => ({ magnet: 'magnet:?xt=urn:btih:abc' }));
    expect(await resolveTorrent({ url: 'https://t.example/dl/1' }, download)).toEqual({
      url: 'magnet:?xt=urn:btih:abc',
    });
  });

  it('reads the page where the redirects ended for its relative links', async () => {
    const download = vi.fn<Downloader>(async ({ url }) =>
      url === 'https://t.example/start'
        ? { blob: new Blob(['<a href="file.torrent">']), finalUrl: 'https://cdn.example/dir/' }
        : { blob: new Blob([url === 'https://cdn.example/dir/file.torrent' ? TORRENT : '']) }
    );
    const { blob } = await resolveTorrent({ url: 'https://t.example/start' }, download);
    expect(await blob?.text()).toBe(TORRENT);
  });

  it('does not let a public page lead to the local network', async () => {
    const download = site({
      'https://t.example/a': '<a href="http://192.168.1.1/x.torrent">',
      'http://192.168.1.1/x.torrent': TORRENT,
    });
    await expect(resolveTorrent({ url: 'https://t.example/a' }, download)).rejects.toMatchObject({
      code: 'NOT_A_TORRENT',
    });
    expect(download).toHaveBeenCalledTimes(1);
  });

  it('does not go round in circles', async () => {
    const download = site({
      'https://t.example/a': '<meta http-equiv="refresh" content="0;url=/b">',
      'https://t.example/b': '<meta http-equiv="refresh" content="0;url=/a">',
    });
    await expect(resolveTorrent({ url: 'https://t.example/a' }, download)).rejects.toMatchObject({
      code: 'NOT_A_TORRENT',
    });
    expect(download).toHaveBeenCalledTimes(2);
  });

  it("reports what the site answered rather than 'not a torrent'", async () => {
    const download = site({
      'https://t.example/a': '<a href="/x.torrent">',
      'https://t.example/x.torrent': new ErrorWithCode('403: Forbidden', 'RESPONSE_IS_NOT_OK'),
    });
    await expect(resolveTorrent({ url: 'https://t.example/a' }, download)).rejects.toThrow(
      '403: Forbidden'
    );
  });

  it('falls back on the magnet of the page when its link fails', async () => {
    const magnet = `magnet:?xt=urn:btih:${'b'.repeat(40)}`;
    const download = site({
      'https://t.example/a': `<a href="/x.torrent"></a><a href="${magnet}">`,
      'https://t.example/x.torrent': new Error('Failed to fetch'),
    });
    expect(await resolveTorrent({ url: 'https://t.example/a' }, download)).toEqual({ url: magnet });
  });
});

describe('findTorrentInPage', () => {
  it('takes the link a download attribute names a torrent', () => {
    expect(
      findTorrentInPage('<a href="/get?id=5" download="x.torrent">', 'https://t.example/t/5').links
    ).toEqual(['https://t.example/get?id=5']);
  });

  it('honours <base> for relative links', () => {
    expect(
      findTorrentInPage(
        '<base href="https://cdn.example/f/"><a href="x.torrent">',
        'https://t.example/'
      ).links
    ).toEqual(['https://cdn.example/f/x.torrent']);
  });

  it('does not take the page itself as its link', () => {
    expect(findTorrentInPage('<a href="#top">', 'https://t.example/x.torrent').links).toEqual([]);
  });
});

describe('describeTorrentError', () => {
  it('names the anti-robot refusals', () => {
    expect(describeTorrentError(new Error('429: Too Many Requests'))).not.toBe(
      '429: Too Many Requests'
    );
    expect(describeTorrentError(new Error('500: Internal'))).toBe('500: Internal');
  });
});
