import rpcPaths from './rpcPaths';

export interface ServerAddress {
  hostname: string;
  port?: number;
  ssl?: boolean;
  pathname?: string;
}

/**
 * Splits what people paste into the address field: a whole URL, a host:port
 * pair or a bracketed IPv6 literal. Saved whole, each of those became a
 * hostname that can never work, such as https://[http://nas.local]:9091/.
 *
 * Only the parts the text really carries are returned. 'http://nas' says
 * nothing of a port: it may well mean Transmission's own, so the field keeps
 * what it had. A port written out is one, even the scheme's own, which
 * URL.port leaves empty. And a whole address, path included, is one a
 * browser would open: on the scheme's port, at the RPC path it leads to.
 */
export default function parseServerAddress(input: string): ServerAddress {
  const text = input.trim();

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const address: ServerAddress = { hostname: url.hostname.replace(/^\[|\]$/g, '') };
      const written = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/?#]*@)?(?:\[[^\]]*\]|[^/:?#]*):(\d+)/i.exec(
        text
      );
      const web = /^https?:$/.test(url.protocol);
      if (written) address.port = parseInt(written[1], 10);
      else if (web && url.pathname !== '/') address.port = url.protocol === 'https:' ? 443 : 80;
      if (url.protocol === 'https:') address.ssl = true;
      else if (url.protocol === 'http:') address.ssl = false;
      if (web && url.pathname !== '/') {
        address.pathname = rpcPaths(url.pathname)[0];
      }
      return address;
    } catch {
      return { hostname: text };
    }
  }

  // What the address bar shows without its scheme: 'nas:9091/transmission/web/'.
  // The path goes first, as the candidates take it; no scheme, no SSL said
  const [, host, path] = /^([^/?#]*)(.*)$/.exec(text) ?? ['', text, ''];
  const address = hostAndPort(host);
  if (path && path !== '/') address.pathname = rpcPaths(path)[0];
  return address;
}

function hostAndPort(text: string): ServerAddress {
  // '[::1]:9091', then 'nas.local:9091'. An unbracketed IPv6 literal has
  // several colons, so it is neither.
  const pair = text.match(/^\[(.+)\]:(\d{1,5})$/) ?? text.match(/^([^:]+):(\d{1,5})$/);
  if (pair) return { hostname: pair[1], port: parseInt(pair[2], 10) };

  return { hostname: text.replace(/^\[|\]$/g, '') };
}
