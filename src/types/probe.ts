import type { ServerConnection } from '../tools/serverUrl';

/**
 * What a server said when asked whether it is a Transmission: 'auth' wants a
 * username and a password, 'denied' refuses this computer, 'host' refuses the
 * name it was called by.
 */
export type ProbeStatus = 'ok' | 'auth' | 'denied' | 'host' | 'notTransmission' | 'unreachable';

export interface ProbeResult {
  status: ProbeStatus;
  /** The one that answered, for 'ok' and 'auth' */
  server?: ServerConnection;
}
