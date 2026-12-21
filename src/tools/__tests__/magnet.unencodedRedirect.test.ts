import { describe, expect, it } from 'vitest';
import { magnetFromUrl } from '../magnet';

const HASH = '0123456789abcdef0123456789abcdef01234567';

/**
 * A redirector that carries the magnet without encoding it:
 * 'https://out.example/?url=magnet:?xt=…&dn=…&tr=…'. URLSearchParams splits
 * the magnet at its own '&', and the first piece is what magnetFromUrl
 * returns: the name and every tracker are dropped, although the whole magnet
 * was found in the address a line before.
 */
describe('magnetFromUrl — a magnet carried unencoded', () => {
  it('keeps its name and trackers', () => {
    const magnet = `magnet:?xt=urn:btih:${HASH}&dn=Name&tr=udp%3A%2F%2Ft.example%3A80`;
    expect(magnetFromUrl(`https://out.example/?url=${magnet}`)).toBe(magnet);
  });
});
