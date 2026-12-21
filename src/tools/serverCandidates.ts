import parseServerAddress from './parseServerAddress';
import type { ServerConnection } from './serverUrl';

export const DEFAULT_PORT = 9091;
export const DEFAULT_RPC_PATH = '/transmission/rpc';

/** The RPC endpoints behind the path of a page: /transmission/web/ is the web interface */
function rpcPaths(path: string): string[] {
  let base = path.split(/[?#]/)[0].replace(/\/index\.html$/, '');
  while (base.endsWith('/')) base = base.slice(0, -1);
  if (base.endsWith('/web')) return [`${base.slice(0, -'/web'.length)}/rpc`];
  if (!base) return [DEFAULT_RPC_PATH];
  return base.endsWith('/rpc') ? [base] : [`${base}/rpc`, base];
}

/** 'https://nas:9091/web/' -> 'https://nas:9091' and '/web/', scheme or not */
function splitPath(address: string): [origin: string, path: string] {
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(address)?.[0] ?? '';
  const start = address.slice(scheme.length).search(/[/?#]/);
  if (start === -1) return [address, ''];
  return [address.slice(0, scheme.length + start), address.slice(scheme.length + start)];
}

/**
 * The servers an address can stand for, the likeliest first. People paste what
 * is in the address bar of their browser, or type a bare host: what the text
 * leaves out is tried instead of asked for.
 *
 * Encrypted comes first when the text does not say, and an address typed with
 * https is never tried without it.
 */
export default function serverCandidates(input: string): ServerConnection[] {
  const [origin, path] = splitPath(input.trim());
  const { hostname, port, ssl } = parseServerAddress(origin);
  if (!hostname || /[\s/@]/.test(hostname)) return [];

  let schemes = [true, false];
  if (ssl !== undefined) schemes = ssl ? [true] : [false, true];
  const standard = (secure: boolean) => ({ ssl: secure, port: secure ? 443 : 80 });
  const usual = (secure: boolean) => ({ ssl: secure, port: DEFAULT_PORT });

  let ends;
  if (port !== undefined) ends = schemes.map((secure) => ({ ssl: secure, port }));
  // A bare host is a machine at home; a URL without a port is what it says
  else if (ssl === undefined) ends = [...schemes.map(usual), ...schemes.map(standard)];
  else ends = [...schemes.map(standard), ...schemes.map(usual)];

  return ends.flatMap((end) =>
    rpcPaths(path).map((pathname) => ({ ssl: end.ssl, hostname, port: end.port, pathname }))
  );
}
