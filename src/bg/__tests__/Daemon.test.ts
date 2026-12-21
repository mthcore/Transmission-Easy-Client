import { describe, it, expect, vi, beforeEach } from 'vitest';
import Daemon, { ALARM_NAME } from '../Daemon';
import type { IBgForDaemon } from '../../types';
import { DAEMON_MAX_RETRIES } from '../../constants';

/** The one config field Daemon reads, mutable so a case can change it. */
let interval = 120000;

function createMockBg(overrides?: Partial<IBgForDaemon>): IBgForDaemon {
  return {
    client: {
      updateTorrents: vi.fn().mockResolvedValue(undefined),
    },
    bgStore: {
      requireConfig: () => ({ backgroundUpdateInterval: interval }),
    },
    ...overrides,
  } satisfies IBgForDaemon;
}

describe('Daemon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('initializes with default state', () => {
    const daemon = new Daemon(createMockBg());
    expect(daemon.isActive).toBe(false);
    expect(daemon.retryCount).toBe(0);
    expect(daemon.inProgress).toBe(false);
  });

  describe('start', () => {
    it('sets isActive and resets retryCount', () => {
      const daemon = new Daemon(createMockBg());
      daemon.retryCount = 5;
      daemon.start();
      expect(daemon.isActive).toBe(true);
      expect(daemon.retryCount).toBe(0);
    });

    it('creates a chrome alarm with correct period', () => {
      const daemon = new Daemon(createMockBg());
      daemon.start();
      expect(chrome.alarms.create).toHaveBeenCalledWith(ALARM_NAME, {
        delayInMinutes: 2,
        periodInMinutes: 2,
      });
    });

    it('enforces minimum 1 minute period', () => {
      interval = 30000; // 30 seconds
      const daemon = new Daemon(createMockBg());
      daemon.start();
      expect(chrome.alarms.create).toHaveBeenCalledWith(ALARM_NAME, {
        delayInMinutes: 1,
        periodInMinutes: 1,
      });
    });

    it('clamps sub-second intervals instead of leaving polling dead', () => {
      interval = 500;
      const daemon = new Daemon(createMockBg());
      daemon.start();
      expect(chrome.alarms.create).toHaveBeenCalledWith(ALARM_NAME, {
        delayInMinutes: 1,
        periodInMinutes: 1,
      });
    });
  });

  describe('stop', () => {
    it('sets isActive to false and clears alarm', () => {
      const daemon = new Daemon(createMockBg());
      daemon.start();
      daemon.stop();
      expect(daemon.isActive).toBe(false);
      expect(chrome.alarms.clear).toHaveBeenCalledWith(ALARM_NAME);
    });
  });

  describe('destroy', () => {
    it('calls stop', () => {
      const daemon = new Daemon(createMockBg());
      daemon.start();
      daemon.destroy();
      expect(daemon.isActive).toBe(false);
      expect(chrome.alarms.clear).toHaveBeenCalledWith(ALARM_NAME);
    });
  });

  describe('handleFire', () => {
    it('calls updateTorrents when client exists', async () => {
      const bg = createMockBg();
      const daemon = new Daemon(bg);
      daemon.handleFire();
      await vi.waitFor(() => expect(bg.client!.updateTorrents).toHaveBeenCalled());
    });

    it('does not fire when already in progress', () => {
      const bg = createMockBg();
      const daemon = new Daemon(bg);
      daemon.inProgress = true;
      daemon.handleFire();
      expect(bg.client!.updateTorrents).not.toHaveBeenCalled();
    });

    it('does not fire when client is null', () => {
      const bg = createMockBg({ client: null as never });
      const daemon = new Daemon(bg);
      daemon.handleFire();
      expect(daemon.inProgress).toBe(false);
    });

    it('resets retryCount on success', async () => {
      const bg = createMockBg();
      const daemon = new Daemon(bg);
      daemon.retryCount = 2;
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.inProgress).toBe(false));
      expect(daemon.retryCount).toBe(0);
    });

    it('increments retryCount on error', async () => {
      const bg = createMockBg();
      vi.mocked(bg.client!.updateTorrents).mockRejectedValue(new Error('Network error'));
      const daemon = new Daemon(bg);
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.inProgress).toBe(false));
      expect(daemon.retryCount).toBe(1);
    });

    it('backs off instead of stopping after exceeding max retries', async () => {
      interval = 120000;
      const bg = createMockBg();
      vi.mocked(bg.client!.updateTorrents).mockRejectedValue(new Error('Network error'));
      const daemon = new Daemon(bg);
      daemon.start();
      daemon.retryCount = 3; // Already at max
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.inProgress).toBe(false));
      // The alarm must survive: nothing else restarts polling with no page open
      expect(daemon.isActive).toBe(true);
      expect(daemon.isBackedOff).toBe(true);
      expect(chrome.alarms.clear).not.toHaveBeenCalled();
      expect(chrome.alarms.create).toHaveBeenLastCalledWith(ALARM_NAME, {
        delayInMinutes: 15,
        periodInMinutes: 15,
      });
    });

    it('does not recreate the back-off alarm on every further failure', async () => {
      const bg = createMockBg();
      vi.mocked(bg.client!.updateTorrents).mockRejectedValue(new Error('Network error'));
      const daemon = new Daemon(bg);
      daemon.start();
      daemon.retryCount = 3;
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.isBackedOff).toBe(true));
      vi.mocked(chrome.alarms.create).mockClear();
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.inProgress).toBe(false));
      // Recreating would push the next attempt back by a full period each time
      expect(chrome.alarms.create).not.toHaveBeenCalled();
    });

    it('returns to the configured period on the first success after a back-off', async () => {
      interval = 120000;
      const bg = createMockBg();
      const daemon = new Daemon(bg);
      daemon.start();
      daemon.backOff();
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.isBackedOff).toBe(false));
      expect(chrome.alarms.create).toHaveBeenLastCalledWith(ALARM_NAME, {
        delayInMinutes: 2,
        periodInMinutes: 2,
      });
    });

    it('never backs off below the configured period', () => {
      interval = 30 * 60000;
      const daemon = new Daemon(createMockBg());
      daemon.start();
      daemon.backOff();
      expect(chrome.alarms.create).toHaveBeenLastCalledWith(ALARM_NAME, {
        delayInMinutes: 30,
        periodInMinutes: 30,
      });
    });

    it('sets inProgress during execution', () => {
      const bg = createMockBg();
      vi.mocked(bg.client!.updateTorrents).mockReturnValue(new Promise(() => {})); // never resolves
      const daemon = new Daemon(bg);
      daemon.handleFire();
      expect(daemon.inProgress).toBe(true);
    });

    it('clears inProgress after completion', async () => {
      const bg = createMockBg();
      const daemon = new Daemon(bg);
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.inProgress).toBe(false));
    });
  });

  describe('across service worker restarts', () => {
    /** chrome.storage.session, which outlives the worker */
    let session: Record<string, unknown>;
    beforeEach(() => {
      interval = 120000;
      session = {};
      vi.mocked(chrome.storage.session.get).mockImplementation(((
        key: string,
        cb: (items: Record<string, unknown>) => void
      ) => cb(key in session ? { [key]: session[key] } : {})) as never);
      vi.mocked(chrome.storage.session.set).mockImplementation(((
        items: Record<string, unknown>,
        cb: () => void
      ) => {
        Object.assign(session, items);
        cb();
      }) as never);
    });

    /** A fresh worker woken by the alarm: new Daemon, start(), then the fire */
    const wake = async (bg: IBgForDaemon) => {
      const daemon = new Daemon(bg);
      daemon.start();
      daemon.handleFire();
      await vi.waitFor(() => expect(daemon.inProgress).toBe(false));
      return daemon;
    };

    it('backs off after enough failures, though each worker saw only one', async () => {
      const bg = createMockBg();
      vi.mocked(bg.client!.updateTorrents).mockRejectedValue(new Error('down'));
      let daemon!: Daemon;
      for (let i = 0; i <= DAEMON_MAX_RETRIES; i++) daemon = await wake(bg);
      expect(daemon.isBackedOff).toBe(true);
      expect(chrome.alarms.create).toHaveBeenLastCalledWith(ALARM_NAME, {
        delayInMinutes: 15,
        periodInMinutes: 15,
      });
    });

    it('stays backed off when the next worker wakes', async () => {
      session.daemonState = { retryCount: DAEMON_MAX_RETRIES + 1, isBackedOff: true };
      const daemon = new Daemon(createMockBg({ client: null as never }));
      daemon.start();
      await vi.waitFor(() => expect(daemon.isBackedOff).toBe(true));
      expect(chrome.alarms.create).toHaveBeenLastCalledWith(ALARM_NAME, {
        delayInMinutes: 15,
        periodInMinutes: 15,
      });
    });

    it('forgets the failures once the server answers again', async () => {
      session.daemonState = { retryCount: DAEMON_MAX_RETRIES + 1, isBackedOff: true };
      const daemon = await wake(createMockBg());
      await vi.waitFor(() => expect(daemon.isBackedOff).toBe(false));
      expect(session.daemonState).toEqual({ retryCount: 0, isBackedOff: false });
      expect(chrome.alarms.create).toHaveBeenLastCalledWith(ALARM_NAME, {
        delayInMinutes: 2,
        periodInMinutes: 2,
      });
    });
  });
});
