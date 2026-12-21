import { describe, it, expect } from 'vitest';
import parseServerAddress from '../parseServerAddress';
import serverCandidates from '../serverCandidates';
import { buildServerUrl } from '../serverUrl';

/**
 * What the address bar shows once the browser hides the scheme, or what people
 * type: a host, its port and the page of the web interface. serverCandidates
 * splits it, but the address field of the settings page (SettingsDraft
 * .normalizeAddress) keeps all of it as the host name, which buildServerUrl
 * then brackets as if it were an IPv6 literal.
 */

const PASTED = '192.168.1.10:9091/transmission/web/';

describe('parseServerAddress — host:port/path without a scheme', () => {
  it('is understood by the candidates already', () => {
    expect(serverCandidates(PASTED)[0]).toMatchObject({
      hostname: '192.168.1.10',
      port: 9091,
      pathname: '/transmission/rpc',
    });
  });

  it('is split over the host, the port and the path', () => {
    expect(parseServerAddress(PASTED)).toEqual({
      hostname: '192.168.1.10',
      port: 9091,
      pathname: '/transmission/rpc',
    });
  });

  it('does not end up as a broken server address', () => {
    const { hostname, port = 9091, pathname = '/transmission/rpc' } = parseServerAddress(PASTED);
    expect(buildServerUrl({ ssl: false, hostname, port, pathname })).toBe(
      'http://192.168.1.10:9091/transmission/rpc'
    );
  });
});
