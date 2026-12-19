import { describe, expect, it, vi } from 'vitest';
import ErrorWithCode from '../ErrorWithCode';
import resolveTorrent, { describeTorrentError, type Downloader } from '../resolveTorrent';

const TORRENT = 'd8:announce9:http://a/4:infod6:lengthi1e4:name1:aee';
const MAGNET = `magnet:?xt=urn:btih:${'a'.repeat(40)}`;

/** A site: what each address answers */
const site = (pages: Record<string, string | Error>) =>
  vi.fn<Downloader>(async ({ url }) => {
    const page = pages[url] ?? '';
    if (page instanceof Error) throw page;
    return { blob: new Blob([page]), finalUrl: url };
  });

describe('resolveTorrent', () => {
  it('trusts the bytes, not the address', async () => {
    const { blob } = await resolveTorrent(
      { url: 'https://t.example/get.php?id=1' },
      site({ 'https://t.example/get.php?id=1': TORRENT })
    );
    expect(await blob?.text()).toBe(TORRENT);
  });

  it('asks nobody for a magnet', async () => {
    const download = site({});
    const url = `https://out.example/?u=${encodeURIComponent(MAGNET)}`;
    expect(await resolveTorrent({ url }, download)).toEqual({ url: MAGNET });
    expect(download).not.toHaveBeenCalled();
  });

  it('goes through the pages in between, saying where each link was', async () => {
    const download = site({
      'https://t.example/a': '<meta http-equiv="refresh" content="0;url=/b">',
      'https://t.example/b': '<a href="/c.torrent">',
      'https://t.example/c.torrent': TORRENT,
    });
    expect((await resolveTorrent({ url: 'https://t.example/a' }, download)).blob).toBeDefined();
    expect(download.mock.calls.map(([{ url }, foundOn]) => [url, foundOn])).toEqual([
      ['https://t.example/a', undefined],
      ['https://t.example/b', 'https://t.example/a'],
      ['https://t.example/c.torrent', 'https://t.example/b'],
    ]);
  });

  it('falls back to the magnet when the file is refused', async () => {
    const download = site({
      'https://t.example/a': `<a href="/c.torrent"><a href="${MAGNET}">`,
      'https://t.example/c.torrent': new ErrorWithCode('403: ', 'RESPONSE_IS_NOT_OK'),
    });
    expect(await resolveTorrent({ url: 'https://t.example/a' }, download)).toEqual({ url: MAGNET });
  });

  it('stops on pages that lead to one another', async () => {
    let page = 0;
    const download = vi.fn<Downloader>(async ({ url }) => ({
      blob: new Blob([`<meta http-equiv="refresh" content="0;url=/p${++page}">`]),
      finalUrl: url,
    }));
    await expect(resolveTorrent({ url: 'https://t.example/' }, download)).rejects.toMatchObject({
      code: 'NOT_A_TORRENT',
    });
    expect(download.mock.calls.length).toBeLessThanOrEqual(6);
  });

  it('does not let a public page point at the local network', async () => {
    const download = site({ 'https://t.example/a': '<a href="http://192.168.1.1/x.torrent">' });
    await expect(resolveTorrent({ url: 'https://t.example/a' }, download)).rejects.toThrow();
    expect(download).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['<input type="password">', 'LOGIN_NEEDED'],
    ['<a href="/a.torrent"><a href="/b.torrent">', 'SEVERAL_TORRENTS'],
    ['nothing', 'NOT_A_TORRENT'],
  ])('says why %s is not enough', async (html, code) => {
    await expect(
      resolveTorrent({ url: 'https://t.example/a' }, site({ 'https://t.example/a': html }))
    ).rejects.toMatchObject({ code });
  });
});

describe('describeTorrentError', () => {
  it('explains what can be done about it', () => {
    expect(describeTorrentError(new ErrorWithCode('x', 'LOGIN_NEEDED'))).toBe('torrentLoginNeeded');
    expect(describeTorrentError(new ErrorWithCode('403: Forbidden', 'RESPONSE_IS_NOT_OK'))).toBe(
      'torrentRefused'
    );
    expect(describeTorrentError(new Error('500: oops'))).toBe('500: oops');
    expect(describeTorrentError(undefined)).toBe('unexpectedError');
  });
});
