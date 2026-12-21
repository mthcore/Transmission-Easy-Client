export const DEFAULT_RPC_PATH = '/transmission/rpc';

/** The RPC endpoints behind the path of a page, likeliest first: /transmission/web/ is the web interface */
export default function rpcPaths(path: string): string[] {
  let base = path.split(/[?#]/)[0].replace(/\/index\.html$/, '');
  while (base.endsWith('/')) base = base.slice(0, -1);
  if (base.endsWith('/web')) return [`${base.slice(0, -'/web'.length)}/rpc`];
  if (!base) return [DEFAULT_RPC_PATH];
  return base.endsWith('/rpc') ? [base] : [`${base}/rpc`, base];
}

/** 'https://nas:9091/web/' -> 'https://nas:9091' and '/web/', scheme or not */
export function splitPath(address: string): [origin: string, path: string] {
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(address)?.[0] ?? '';
  const start = address.slice(scheme.length).search(/[/?#]/);
  if (start === -1) return [address, ''];
  return [address.slice(0, scheme.length + start), address.slice(scheme.length + start)];
}
