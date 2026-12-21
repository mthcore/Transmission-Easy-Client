import { describe, expect, it } from 'vitest';
import serverCandidates from '../serverCandidates';
import { buildServerUrl } from '../serverUrl';

const urls = (text: string) => serverCandidates(text).map(buildServerUrl);

describe('serverCandidates', () => {
  it.each([
    // What the address bar shows for the web interface
    [
      'http://nas.local:9091/transmission/web/',
      ['http://nas.local:9091/transmission/rpc', 'https://nas.local:9091/transmission/rpc'],
    ],
    [
      'https://nas.local:8443/transmission/web/index.html#files',
      ['https://nas.local:8443/transmission/rpc'],
    ],
    // A bare host: the port of Transmission, then those of a web server
    [
      'nas.local',
      [
        'https://nas.local:9091/transmission/rpc',
        'http://nas.local:9091/transmission/rpc',
        'https://nas.local:443/transmission/rpc',
        'http://nas.local:80/transmission/rpc',
      ],
    ],
    // A URL without a port is behind a web server first
    [
      'https://box.example/',
      ['https://box.example:443/transmission/rpc', 'https://box.example:9091/transmission/rpc'],
    ],
    [
      ' 192.168.1.10:8080 ',
      ['https://192.168.1.10:8080/transmission/rpc', 'http://192.168.1.10:8080/transmission/rpc'],
    ],
    // Served from the root of its host
    ['https://nas:1/web/', ['https://nas:1/rpc']],
    ['https://[::1]:9091', ['https://[::1]:9091/transmission/rpc']],
    ['https://nas:1/torrents/rpc/', ['https://nas:1/torrents/rpc']],
    // Another path may be the endpoint, or what it is under
    ['https://nas:1/torrents', ['https://nas:1/torrents/rpc', 'https://nas:1/torrents']],
  ])('reads %s', (text, expected) => {
    expect(urls(text)).toEqual(expected);
  });

  it.each(['', '   ', 'my server', 'http://', 'user:secret@nas.local'])(
    'has nothing to try for %j',
    (text) => {
      expect(serverCandidates(text)).toEqual([]);
    }
  );

  it('never drops the encryption that was typed', () => {
    for (const text of ['https://nas', 'https://nas:9091', 'HTTPS://nas/transmission']) {
      expect(serverCandidates(text).every(({ ssl }) => ssl)).toBe(true);
    }
  });
});
