import fetchWithTimeout from '../tools/fetchWithTimeout';
import { toBasicAuthValue } from '../tools/basicAuth';
import { buildServerUrl, type ServerConnection } from '../tools/serverUrl';
import type { ProbeResult, ProbeStatus } from '../types/probe';

/** Someone is watching a spinner: less patient than the requests of the list */
const PROBE_TIMEOUT_MS = 10_000;
/** How much longer a better candidate is waited for, once another one answered */
const GRACE_MS = 1500;

interface Credentials {
  login: string;
  password: string;
}

const found = (status: ProbeStatus | undefined) => status === 'ok' || status === 'auth';

/** When none is the one: what says most about why comes first */
const FAILURES: ProbeStatus[] = ['denied', 'host', 'notTransmission', 'unreachable'];

async function probeOne(server: ServerConnection, account?: Credentials): Promise<ProbeStatus> {
  const ask = (token: string) =>
    fetchWithTimeout(
      buildServerUrl(server),
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Transmission-Session-Id': token,
          ...(account && { Authorization: toBasicAuthValue(account.login, account.password) }),
        },
        body: JSON.stringify({ method: 'session-get', arguments: { fields: ['version'] } }),
        // Neither the browser's own sign-ins nor another address may answer for it
        credentials: 'omit',
        redirect: 'manual',
      },
      PROBE_TIMEOUT_MS,
      async (response) => ({
        status: response.status,
        token: response.headers.get('X-Transmission-Session-Id'),
        body: response.ok ? await response.text() : '',
      })
    );

  try {
    let answer = await ask('');
    // Its way to hand out the session id, and the surest sign of a Transmission
    if (answer.status === 409 && answer.token) answer = await ask(answer.token);
    if (answer.status === 401) return 'auth';
    if (answer.status === 403) return 'denied';
    if (answer.status === 421) return 'host';
    return isSuccess(answer.body) ? 'ok' : 'notTransmission';
  } catch {
    return 'unreachable';
  }
}

function isSuccess(body: string): boolean {
  try {
    return JSON.parse(body)?.result === 'success';
  } catch {
    return false;
  }
}

/**
 * Finds which of these servers is a Transmission, without saving anything.
 *
 * All are asked at once and the first of the list wins, not the fastest: an
 * encrypted connection must not lose to a plain one by a few milliseconds.
 */
export default function probeServer(
  servers: ServerConnection[],
  account?: Credentials
): Promise<ProbeResult> {
  const statuses: (ProbeStatus | undefined)[] = servers.map(() => undefined);
  if (!servers.length) return Promise.resolve({ status: 'unreachable' });

  return new Promise((resolve) => {
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      clearTimeout(timer);
      const index = statuses.findIndex(found);
      resolve(
        index === -1
          ? { status: FAILURES.find((status) => statuses.includes(status)) ?? 'unreachable' }
          : { status: statuses[index] as ProbeStatus, server: servers[index] }
      );
    };

    servers.forEach(async (server, index) => {
      statuses[index] = await probeOne(server, account);
      const leader = statuses.findIndex((status) => status === undefined || found(status));
      if (leader === -1 || statuses[leader]) finish();
      else if (statuses.some(found)) timer ??= setTimeout(finish, GRACE_MS);
    });
  });
}
