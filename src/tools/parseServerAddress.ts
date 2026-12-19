export interface ServerAddress {
  hostname: string;
  port?: number;
  ssl?: boolean;
}

/**
 * Splits what people paste into the address field: a whole URL, a host:port
 * pair or a bracketed IPv6 literal. Saved whole, each of those became a
 * hostname that can never work, such as https://[http://nas.local]:9091/.
 *
 * Only the parts the text really carries are returned. A port that is the
 * scheme's own default is not one of them: URL.port is empty for it.
 */
export default function parseServerAddress(input: string): ServerAddress {
  const text = input.trim();

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    try {
      const url = new URL(text);
      const address: ServerAddress = { hostname: url.hostname.replace(/^\[|\]$/g, '') };
      if (url.port) address.port = parseInt(url.port, 10);
      if (url.protocol === 'https:') address.ssl = true;
      else if (url.protocol === 'http:') address.ssl = false;
      return address;
    } catch {
      return { hostname: text };
    }
  }

  // '[::1]:9091', then 'nas.local:9091'. An unbracketed IPv6 literal has
  // several colons, so it is neither.
  const pair = text.match(/^\[(.+)\]:(\d{1,5})$/) ?? text.match(/^([^:]+):(\d{1,5})$/);
  if (pair) return { hostname: pair[1], port: parseInt(pair[2], 10) };

  return { hostname: text.replace(/^\[|\]$/g, '') };
}
