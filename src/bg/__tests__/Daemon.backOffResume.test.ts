import { describe, it, expect, vi, beforeEach } from 'vitest';
import Daemon, { ALARM_NAME } from '../Daemon';
import type { IBgForDaemon } from '../../types';
import { DAEMON_MAX_RETRIES } from '../../constants';

/**
 * TransmissionClient's onConnected starts the daemon again when a request
 * reaches the server while it is backed off. That start must not read back
 * the failures kept in session storage, which still say "backed off".
 */
describe('Daemon: a request reaching the daemon ends the back-off', () => {
  let session: Record<string, unknown>;

  beforeEach(() => {
    vi.clearAllMocks();
    session = {};
    vi.mocked(chrome.storage.session.get).mockImplementation(((
      key: string,
      cb: (items: Record<string, unknown>) => void
    ) => setTimeout(() => cb(key in session ? { [key]: session[key] } : {}), 0)) as never);
    vi.mocked(chrome.storage.session.set).mockImplementation(((
      items: Record<string, unknown>,
      cb: () => void
    ) => {
      Object.assign(session, items);
      cb();
    }) as never);
  });

  it('stays at the configured period once the server answers again', async () => {
    const ref: { daemon?: Daemon } = {};
    const bg: IBgForDaemon = {
      client: {
        // As the transport does: onConnected (daemon.start) runs when the
        // response arrives, before updateTorrents resolves
        updateTorrents: vi.fn().mockImplementation(() => {
          // As TransmissionClient's onConnected does
          if (ref.daemon?.isActive && ref.daemon.isBackedOff) ref.daemon.start(true);
          return Promise.resolve(undefined);
        }),
      },
      bgStore: { requireConfig: () => ({ backgroundUpdateInterval: 120000 }) },
    };
    session.daemonState = { retryCount: DAEMON_MAX_RETRIES + 1, isBackedOff: true };

    const daemon = (ref.daemon = new Daemon(bg));
    daemon.start();
    await vi.waitFor(() => expect(daemon.isBackedOff).toBe(true));

    daemon.handleFire();
    await vi.waitFor(() => expect(daemon.inProgress).toBe(false));
    // Let the storage read started by start() settle
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(daemon.isBackedOff).toBe(false);
    expect(chrome.alarms.create).toHaveBeenLastCalledWith(ALARM_NAME, {
      delayInMinutes: 2,
      periodInMinutes: 2,
    });
    expect(session.daemonState).toEqual({ retryCount: 0, isBackedOff: false });
  });
});
