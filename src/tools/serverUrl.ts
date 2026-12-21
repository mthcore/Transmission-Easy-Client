/** Where the daemon answers: the parts the settings keep of its address */
export interface ServerConnection {
  ssl: boolean;
  hostname: string;
  port: number;
  pathname: string;
}

/**
 * Builds the daemon URL without Node's `url` module: importing it pulled qs and
 * punycode into both shipped bundles, whose Function-constructor calls make
 * every AMO review flag the add-on for eval usage.
 */
export function buildServerUrl({ ssl, hostname, port, pathname }: ServerConnection): string {
  const protocol = ssl ? 'https' : 'http';
  // IPv6 literals are stored unbracketed (the RPC transport brackets them)
  const host = hostname.includes(':') && !hostname.startsWith('[') ? `[${hostname}]` : hostname;
  let path = pathname || '';
  if (path && !path.startsWith('/')) {
    path = `/${path}`;
  }
  // '#' or '?' in a configured path would end the path component and turn the
  // rest into a fragment or a query, so the request went somewhere else
  // entirely. Node's url.format escaped these; hand-building has to as well.
  path = path.replace(/#/g, '%23').replace(/\?/g, '%3F');
  return `${protocol}://${host}:${port}${path}`;
}
