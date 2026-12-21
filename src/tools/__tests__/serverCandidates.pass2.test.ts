import { describe, it, expect } from 'vitest';
import serverCandidates, { DEFAULT_PORT } from '../serverCandidates';
import { buildServerUrl } from '../serverUrl';

const urls = (text: string) => serverCandidates(text).map(buildServerUrl);

describe('serverCandidates — pass 2', () => {
  it('splits a host, its port and a path typed without a scheme', () => {
    expect(urls('nas.local:9091/transmission/web/')).toEqual([
      'https://nas.local:9091/transmission/rpc',
      'http://nas.local:9091/transmission/rpc',
    ]);
  });

  it('brackets an IPv6 literal in every candidate', () => {
    expect(urls('[::1]:9091')).toEqual([
      'https://[::1]:9091/transmission/rpc',
      'http://[::1]:9091/transmission/rpc',
    ]);
  });

  it('tries the path itself after the RPC under it, for a reverse proxy', () => {
    expect(urls('https://box.example/torrents')).toEqual([
      'https://box.example:443/torrents/rpc',
      'https://box.example:443/torrents',
      `https://box.example:${DEFAULT_PORT}/torrents/rpc`,
      `https://box.example:${DEFAULT_PORT}/torrents`,
    ]);
  });

  it.each(['', '   ', 'user@nas', 'http://', 'nas local'])('has nothing for %j', (text) => {
    expect(serverCandidates(text)).toEqual([]);
  });

  it('drops the credentials of a URL', () => {
    expect(urls('http://me:pw@nas:9091/')).toEqual([
      'http://nas:9091/transmission/rpc',
      'https://nas:9091/transmission/rpc',
    ]);
  });
});
