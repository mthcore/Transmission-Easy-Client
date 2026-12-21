import { describe, expect, it } from 'vitest';
import { findMagnets, findTorrentLinksInText, magnetFromUrl } from '../magnet';

const HASH = 'a'.repeat(40);
const MAGNET = `magnet:?xt=urn:btih:${HASH}&dn=x`;

describe('findMagnets', () => {
  it.each([
    ['plain', MAGNET],
    ['in an attribute', `<a href="${MAGNET.replaceAll('&', '&amp;')}">`],
    ['in a script', `{"m":"${MAGNET.replaceAll('&', '\\u0026')}"}`],
  ])('reads one %s', (_, text) => {
    expect(findMagnets(text)).toEqual([MAGNET]);
  });

  it('counts one torrent once, whatever its trackers', () => {
    expect(findMagnets(`${MAGNET} ${MAGNET}&tr=udp%3A%2F%2Fb`)).toEqual([MAGNET]);
  });

  it('writes it the way the daemon reads it', () => {
    // The daemon knows 'magnet:?' and 'xt=urn:btih:' in small letters only
    expect(findMagnets(`MAGNET:?XT=URN:BTIH:${HASH}&dn=x`)).toEqual([MAGNET]);
  });

  it.each([
    ['a sentence', `Get it here: ${MAGNET}.`],
    ['brackets', `(see ${MAGNET}).`],
    ['a list', `${MAGNET}, then the next`],
  ])('leaves out the end of %s', (_, text) => {
    expect(findMagnets(text)).toEqual([MAGNET]);
  });

  it('keeps a bracket the magnet opened itself', () => {
    const named = `magnet:?xt=urn:btih:${HASH}&dn=Show(2024)`;
    expect(findMagnets(`${named}.`)).toEqual([named]);
  });

  it('takes a hybrid magnet for the torrent its v1 form names', () => {
    const hybrid = `magnet:?xt=urn:btmh:1220${'b'.repeat(64)}&xt=urn:btih:${HASH}`;
    expect(findMagnets(`${MAGNET} ${hybrid}`)).toEqual([MAGNET]);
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

describe('magnetFromUrl — a magnet as it was typed', () => {
  it('tidies it as well', () => {
    expect(magnetFromUrl(`MAGNET:?XT=URN:BTIH:${HASH}&dn=x)`)).toBe(MAGNET);
  });
});
