import { describe, expect, it } from 'vitest';
import findTorrentInPage from '../findTorrentInPage';
import { findMagnets } from '../magnet';

const HASH = '0123456789abcdef0123456789abcdef01234567';
const TRACKER = 'udp://tracker.example:80/announce';

/**
 * A magnet written by json_encode (PHP's default escapes '/' as '\/'), the way
 * many tracker pages put it in an inline script. findMagnets already undoes
 * '\u0026' for exactly this case, but stops at the first backslash: the
 * tracker is cut down to 'udp' and every tracker after it is lost.
 */
describe('a magnet in a page script, with escaped slashes', () => {
  const escaped = `magnet:?xt=urn:btih:${HASH}&dn=Name&tr=udp:\\/\\/tracker.example:80\\/announce&tr=http:\\/\\/second.example\\/a`;

  it('keeps its trackers', () => {
    const [magnet] = findMagnets(`<script>var t = {"magnet":"${escaped}"};</script>`);
    expect(magnet).toContain(`&tr=${TRACKER}`);
    expect(magnet).toContain('&tr=http://second.example/a');
  });

  it('is the one the page gives, even when a link to it comes later', () => {
    const page =
      `<script>window.__DATA__ = {"magnet":"${escaped}"};</script>` +
      `<a href="magnet:?xt=urn:btih:${HASH}&amp;dn=Name&amp;tr=${TRACKER}">Magnet</a>`;
    const found = findTorrentInPage(page, 'https://t.example/torrent/1');
    expect(found.magnet).toContain(`&tr=${TRACKER}`);
  });
});
