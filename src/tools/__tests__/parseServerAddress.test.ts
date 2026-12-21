import { describe, it, expect } from 'vitest';
import parseServerAddress from '../parseServerAddress';

describe('parseServerAddress', () => {
  it.each([
    ['nas.local', { hostname: 'nas.local' }],
    ['  nas.local  ', { hostname: 'nas.local' }],
    ['http://nas.local:8080', { hostname: 'nas.local', port: 8080, ssl: false }],
    [
      'https://nas.local:8443/transmission/',
      { hostname: 'nas.local', port: 8443, ssl: true, pathname: '/transmission/rpc' },
    ],
    // Written out, the scheme's own port is meant, though URL.port leaves it out
    ['https://nas.local:443', { hostname: 'nas.local', port: 443, ssl: true }],
    // No port and no path: it may mean Transmission's own, so the field keeps it
    ['http://nas.local', { hostname: 'nas.local', ssl: false }],
    // A whole address, as a reverse proxy serves it
    [
      'https://nas.example.com/transmission/rpc',
      { hostname: 'nas.example.com', port: 443, ssl: true, pathname: '/transmission/rpc' },
    ],
    [
      'http://nas.local/transmission/web/',
      { hostname: 'nas.local', port: 80, ssl: false, pathname: '/transmission/rpc' },
    ],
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
