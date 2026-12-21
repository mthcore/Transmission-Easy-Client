export const DEFAULT_RPC_PATH = '/transmission/rpc';

/** The RPC endpoints behind the path of a page, likeliest first: /transmission/web/ is the web interface */
export default function rpcPaths(path: string): string[] {
  let base = path.split(/[?#]/)[0].replace(/\/index\.html$/, '');
  while (base.endsWith('/')) base = base.slice(0, -1);
  if (base.endsWith('/web')) return [`${base.slice(0, -'/web'.length)}/rpc`];
  if (!base) return [DEFAULT_RPC_PATH];
  return base.endsWith('/rpc') ? [base] : [`${base}/rpc`, base];
}
