import { describe, it, expect } from 'vitest';
import parseServerAddress from '../parseServerAddress';

describe('parseServerAddress — pass 2', () => {
  it.each([
    // Credentials in a URL are not a host name; they are left out
    ['http://user:pw@nas:9091/', { hostname: 'nas', port: 9091, ssl: false }],
    // A port written with a leading zero is still that port
    ['http://nas.local:09091', { hostname: 'nas.local', port: 9091, ssl: false }],
    ['nas.local:09091', { hostname: 'nas.local', port: 9091 }],
    // The scheme's own port, written out, is kept
    ['http://nas:80/', { hostname: 'nas', port: 80, ssl: false }],
    ['HTTPS://NAS.local', { hostname: 'nas.local', ssl: true }],
    [' [fe80::1]:9091 ', { hostname: 'fe80::1', port: 9091 }],
    // A path leads to the RPC behind it, on the scheme's port
    [
      'http://[::1]/transmission/web/',
      { hostname: '::1', port: 80, ssl: false, pathname: '/transmission/rpc' },
    ],
    [
      'http://nas.local:9091/transmission/web/#/torrents',
      { hostname: 'nas.local', port: 9091, ssl: false, pathname: '/transmission/rpc' },
    ],
    [
      'http://nas:9091/transmission/rpc/',
      { hostname: 'nas', port: 9091, ssl: false, pathname: '/transmission/rpc' },
    ],
    [
      'https://box.example/transmission/web/index.html?x=1',
      { hostname: 'box.example', port: 443, ssl: true, pathname: '/transmission/rpc' },
    ],
    // A query alone is no path
    ['http://nas.local:9091?x', { hostname: 'nas.local', port: 9091, ssl: false }],
    // Another scheme says nothing of encryption
    ['ftp://nas:21', { hostname: 'nas', port: 21 }],
  ])('reads %j', (input, expected) => {
    expect(parseServerAddress(input)).toEqual(expected);
  });

  it('keeps a port out of range for the field to refuse', () => {
    expect(parseServerAddress('nas:99999')).toEqual({ hostname: 'nas', port: 99999 });
  });
});
