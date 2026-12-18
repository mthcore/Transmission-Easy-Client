import { describe, expect, it } from 'vitest';
import findTorrentInPage from '../findTorrentInPage';

const PAGE = 'https://t.example/details.php?id=12';
const find = (html: string, page = PAGE) => findTorrentInPage(html, page);

describe('findTorrentInPage', () => {
  it('follows a page that only waits', () => {
    expect(find('<meta http-equiv="refresh" content="3; url=/get?id=1">').links).toEqual([
      'https://t.example/get?id=1',
    ]);
    expect(find(String.raw`<script>location.href = "\/download.php?id=1"</script>`).links).toEqual([
      'https://t.example/download.php?id=1',
    ]);
  });

  it('leaves a script that opens something else alone', () => {
    expect(find('<script>location.href = "/login"</script>').links).toEqual([]);
  });

  it('takes the only .torrent link, once', () => {
    const found = find('<a href="/f/a.torrent">x</a><a href=\'/f/a.torrent#top\'>y</a>');
    expect(found.links).toEqual(['https://t.example/f/a.torrent']);
    expect(found.several).toBe(false);
  });

  it('does not choose between several torrents', () => {
    const found = find('<a href="/f/a.torrent">x</a><a href="/f/b.torrent">y</a>');
    expect(found.links).toEqual([]);
    expect(found.several).toBe(true);
  });

  it('chooses the one that carries the id of the page', () => {
    expect(
      find(
        '<a href="/download.php?id=99">similar</a><a href="/download.php?id=12&amp;k=a">this</a>' +
          '<a href="/report.php?id=12">report</a>'
      ).links
    ).toEqual(['https://t.example/download.php?id=12&k=a']);
  });

  it('resolves links against <base>', () => {
    expect(find('<base href="https://cdn.example/x/"><a href="a.torrent">').links).toEqual([
      'https://cdn.example/x/a.torrent',
    ]);
  });

  it('keeps the magnet only when there is one', () => {
    const magnet = (digit: string) => `magnet:?xt=urn:btih:${digit.repeat(40)}`;
    expect(find(`<a href="${magnet('1')}">`).magnet).toBe(magnet('1'));
    const two = find(`<a href="${magnet('1')}"><a href="${magnet('2')}">`);
    expect(two.magnet).toBeUndefined();
    expect(two.several).toBe(true);
  });

  it('reads a tag whose attributes contain markup', () => {
    expect(find(`<a onmouseover="tip('<b>x</b>')" href="/f/a.torrent">x</a>`).links).toEqual([
      'https://t.example/f/a.torrent',
    ]);
  });

  it('recognises a login page', () => {
    expect(find('<input name="p" type="password">').login).toBe(true);
    expect(find('<input name="q" type="search">').login).toBe(false);
  });

  it('reads a hostile page in reasonable time', () => {
    const start = performance.now();
    find('<a '.repeat(200_000));
    find(`<a href="${'x'.repeat(1_000_000)}`);
    find('location="x'.repeat(100_000));
    find('magnet:?xt='.repeat(100_000));
    find(`<a ${'a'.repeat(1_000_000)}>`);
    find(`<a ${'a="" '.repeat(200_000)}`);
    expect(performance.now() - start).toBeLessThan(3000);
  });
});
