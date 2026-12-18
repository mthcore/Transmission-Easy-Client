import { describe, it, expect } from 'vitest';
import parseServerAddress from '../parseServerAddress';

describe('parseServerAddress', () => {
  it.each([
    ['nas.local', { hostname: 'nas.local' }],
    ['  nas.local  ', { hostname: 'nas.local' }],
    ['http://nas.local:8080', { hostname: 'nas.local', port: 8080, ssl: false }],
    ['https://nas.local:8443/transmission/', { hostname: 'nas.local', port: 8443, ssl: true }],
    // The scheme's own default port is not in URL.port: the typed one is kept
    ['https://nas.local:443', { hostname: 'nas.local', ssl: true }],
    ['http://nas.local', { hostname: 'nas.local', ssl: false }],
    ['nas.local:8080', { hostname: 'nas.local', port: 8080 }],
    ['[::1]:8080', { hostname: '::1', port: 8080 }],
    ['http://[::1]:8080', { hostname: '::1', port: 8080, ssl: false }],
    ['[fe80::1]', { hostname: 'fe80::1' }],
    // Several colons: an address, not a port
    ['fe80::1:2:3', { hostname: 'fe80::1:2:3' }],
    ['http://', { hostname: 'http://' }],
  ])('reads %s', (input, expected) => {
    expect(parseServerAddress(input)).toEqual(expected);
  });
});
