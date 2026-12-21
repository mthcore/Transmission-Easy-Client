import { describe, expect, it, vi } from 'vitest';
import resolveTorrent, { type Downloader } from '../resolveTorrent';

/**
 * A torrent's page links its own .torrent and those of related torrents.
 * findTorrentInPage picks the one that shares the page's id, but still says
 * `several`. When that link answers with a login page, resolveTorrent checks
 * `several` before the failure it got, so the user is told the page offers
 * several torrents instead of being asked to log in.
 */
describe('resolveTorrent — the chosen link asks for a login', () => {
  it('says a login is needed, not that there are several torrents', async () => {
    const pages: Record<string, string> = {
      'https://t.example/torrent/1':
        '<a href="/dl/1.torrent">this one</a><a href="/dl/2.torrent">related</a>',
      'https://t.example/dl/1.torrent':
        '<form><input name="user"><input type="password" name="pass"></form>',
    };
    const download = vi.fn<Downloader>(async ({ url }) => ({
      blob: new Blob([pages[url] ?? '']),
      finalUrl: url,
    }));

    await expect(
      resolveTorrent({ url: 'https://t.example/torrent/1' }, download)
    ).rejects.toMatchObject({ code: 'LOGIN_NEEDED' });
    // Only the matching link was tried
    expect(download.mock.calls.map(([{ url }]) => url)).toEqual([
      'https://t.example/torrent/1',
      'https://t.example/dl/1.torrent',
    ]);
  });
});
