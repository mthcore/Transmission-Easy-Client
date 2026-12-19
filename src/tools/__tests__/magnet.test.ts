import { describe, expect, it } from 'vitest';
import { findMagnets, findTorrentLinksInText, magnetFromUrl } from '../magnet';

const HASH = 'a'.repeat(40);
const MAGNET = `magnet:?xt=urn:btih:${HASH}&dn=x`;

describe('findMagnets', () => {
  it.each([
    ['plain', MAGNET],
    ['in an attribute', `<a href="${MAGNET.replace('&', '&amp;')}">`],
    ['in a script', `{"m":"${MAGNET.replace('&', '\\u0026')}"}`],
  ])('reads one %s', (_, text) => {
    expect(findMagnets(text)).toEqual([MAGNET]);
  });

  it('counts one torrent once, whatever its trackers', () => {
    expect(findMagnets(`${MAGNET} ${MAGNET}&tr=udp%3A%2F%2Fb`)).toEqual([MAGNET]);
  });

  it('ignores a magnet that names no torrent', () => {
    expect(findMagnets('magnet:?dn=x&tr=udp%3A%2F%2Fb')).toEqual([]);
  });
});

describe('magnetFromUrl', () => {
  it('finds the one a redirector carries', () => {
    expect(magnetFromUrl(`https://out.example/?url=${encodeURIComponent(MAGNET)}`)).toBe(MAGNET);
    expect(magnetFromUrl(`https://out.example/${encodeURIComponent(MAGNET)}`)).toBe(MAGNET);
  });

  it('says nothing of an ordinary address', () => {
    expect(magnetFromUrl('https://example.com/a.torrent')).toBeUndefined();
    expect(magnetFromUrl('https://example.com/%E0%A4%A?magnet:')).toBeUndefined();
  });
});

describe('findTorrentLinksInText', () => {
  it('prefers magnets, then links, then a hash', () => {
    expect(findTorrentLinksInText(`https://a.example/1 ${MAGNET}`)).toEqual([MAGNET]);
    expect(findTorrentLinksInText(`see https://a.example/${HASH}`)).toEqual([
      `https://a.example/${HASH}`,
    ]);
    expect(findTorrentLinksInText(` ${HASH.toUpperCase()} `)).toEqual([
      `magnet:?xt=urn:btih:${HASH}`,
    ]);
  });

  it('finds nothing in a sentence', () => {
    expect(findTorrentLinksInText('Download this now')).toEqual([]);
  });
});
