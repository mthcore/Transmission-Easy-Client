import { describe, expect, it } from 'vitest';
import { findMagnets, findTorrentLinksInText, magnetFromUrl } from '../magnet';

const HASH = '0123456789abcdef0123456789abcdef01234567';
const V2 = `1220${HASH}${HASH.slice(0, 24)}`;
const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

describe('findMagnets — how magnets are written', () => {
  it('reads one from an HTML attribute, the & written as an entity', () => {
    expect(findMagnets(`<a href="magnet:?xt=urn:btih:${HASH}&amp;dn=A&#38;tr=x">`)).toEqual([
      `magnet:?xt=urn:btih:${HASH}&dn=A&tr=x`,
    ]);
  });

  it('reads one from a script, the & and = escaped', () => {
    expect(findMagnets(`"magnet:?xt=urn:btih:${HASH}\\u0026dn\\u003dA"`)).toEqual([
      `magnet:?xt=urn:btih:${HASH}&dn=A`,
    ]);
  });

  it('takes a base32 hash and a v2-only magnet', () => {
    expect(findMagnets(`magnet:?xt=urn:btih:${BASE32}`)).toEqual([`magnet:?xt=urn:btih:${BASE32}`]);
    expect(findMagnets(`magnet:?xt=urn:btmh:${V2}`)).toEqual([`magnet:?xt=urn:btmh:${V2}`]);
  });

  it('finds the topic wherever it sits in the magnet', () => {
    expect(findMagnets(`magnet:?dn=x&tr=y&xt=urn:btih:${HASH}`)).toHaveLength(1);
  });

  it('counts a hybrid magnet with its v1 form once, whichever comes first', () => {
    const hybrid = `magnet:?xt=urn:btmh:${V2}&xt=urn:btih:${HASH}`;
    expect(findMagnets(`magnet:?xt=urn:btih:${HASH} ${hybrid}`)).toHaveLength(1);
  });

  it('counts the same hash in two cases once', () => {
    expect(
      findMagnets(`magnet:?xt=urn:btih:${HASH} magnet:?xt=urn:btih:${HASH.toUpperCase()}`)
    ).toHaveLength(1);
  });

  it('keeps an encoded tracker whole', () => {
    const magnet = `magnet:?xt=urn:btih:${HASH}&tr=udp%3A%2F%2Ft.example%3A80%2Fannounce`;
    expect(findMagnets(`${magnet};`)).toEqual([magnet]);
  });

  it('keeps a tracker with its own query', () => {
    const magnet = `magnet:?xt=urn:btih:${HASH}&tr=http://t.example/announce?passkey=abc`;
    expect(findMagnets(magnet)).toEqual([magnet]);
  });

  it('lowers the numbered xt.1 key as the plain one', () => {
    expect(findMagnets(`MAGNET:?XT.1=URN:BTIH:${HASH}`)).toEqual([`magnet:?xt.1=urn:btih:${HASH}`]);
  });

  it('ignores magnets with a tracker or a name only', () => {
    expect(findMagnets('magnet:?tr=udp://t.example magnet:?dn=x')).toEqual([]);
  });
});

describe('magnetFromUrl', () => {
  it('reads a magnet carried in the path, encoded', () => {
    const magnet = `magnet:?xt=urn:btih:${HASH}&dn=A`;
    expect(magnetFromUrl(`https://out.example/go/${encodeURIComponent(magnet)}`)).toBe(magnet);
  });

  it('keeps a + the redirector decoded to a space', () => {
    expect(
      magnetFromUrl(`https://out.example/?u=magnet%3A%3Fxt%3Durn%3Abtih%3A${HASH}%26dn%3DA+B`)
    ).toBe(`magnet:?xt=urn:btih:${HASH}&dn=A+B`);
  });

  it('gives back a magnet that names no torrent as it is', () => {
    expect(magnetFromUrl('magnet:?tr=udp://t.example')).toBe('magnet:?tr=udp://t.example');
  });

  it('survives a broken escape', () => {
    expect(magnetFromUrl('https://out.example/%E0%A4%A/magnet%3A')).toBeUndefined();
  });
});

describe('findTorrentLinksInText', () => {
  it('turns bare hashes into magnets, once each', () => {
    expect(findTorrentLinksInText(`${HASH} ${HASH.toUpperCase()}`)).toEqual([
      `magnet:?xt=urn:btih:${HASH}`,
    ]);
  });

  it('leaves a hash inside an address to the address', () => {
    expect(findTorrentLinksInText(`https://t.example/${HASH}.torrent`)).toEqual([
      `https://t.example/${HASH}.torrent`,
    ]);
  });

  it('does not take a longer hex run for a hash', () => {
    expect(findTorrentLinksInText(`${HASH}ff`)).toEqual([]);
  });
});
