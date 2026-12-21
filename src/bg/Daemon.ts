import getLogger from '../tools/getLogger';
import { storageGet, storageSet } from '../tools/chromeStorage';
import type { IBgForDaemon } from '../types';
import {
  BG_UPDATE_INTERVAL,
  DAEMON_BACKOFF_PERIOD_MINUTES,
  DAEMON_MAX_RETRIES,
  MIN_BG_UPDATE_INTERVAL,
} from '../constants';

const logger = getLogger('Daemon');

const ALARM_NAME = 'transmissionDaemon';

/**
 * The failures so far, kept in session storage: with every page closed, the
 * worker that counted them is gone before the next alarm, and a count that
 * restarts from nothing on each wake never reaches the back-off.
 */
const STATE_KEY = 'daemonState';
interface DaemonState {
  retryCount: number;
  isBackedOff: boolean;
}

class Daemon {
  bg: IBgForDaemon;
  isActive: boolean;
  retryCount: number;
  inProgress: boolean;
  /** Polling at DAEMON_BACKOFF_PERIOD_MINUTES after repeated failures. */
  isBackedOff: boolean;
  /** Settles once the failures counted by an earlier worker are known */
  private recalled: Promise<void> = Promise.resolve();

  constructor(bg: IBgForDaemon) {
    this.bg = bg;

    this.isActive = false;
    this.retryCount = 0;
    this.inProgress = false;
    this.isBackedOff = false;
  }

  get bgStore(): IBgForDaemon['bgStore'] {
    return this.bg.bgStore;
  }

  handleFire(): void {
    logger.info('Fire');
    if (this.inProgress) return;

    const client = this.bg.client;
    if (!client) return;

    this.inProgress = true;
    this.recalled
      .then(() => client.updateTorrents())
      .then(
        () => {
          const wasBackedOff = this.isBackedOff;
          const hadFailed = wasBackedOff || this.retryCount > 0;
          this.retryCount = 0;
          this.isBackedOff = false;
          if (hadFailed) this.remember();
          if (wasBackedOff && this.isActive) this.start(true);
        },
        (err) => {
          logger.error('updateTorrents error', err);
          ++this.retryCount;
          this.remember();
          if (this.retryCount > DAEMON_MAX_RETRIES && !this.isBackedOff) {
            // Slow down rather than stop. Stopping cleared the alarm, and only a
            // successful request could recreate it — which, with every page
            // closed, never came: a daemon that rebooted overnight left the
            // badge and completion notifications dead until the popup was opened
            logger.warn(`Daemon backing off after ${DAEMON_MAX_RETRIES} retries, cause`, err);
            this.backOff();
          }
        }
      )
      .finally(() => {
        this.inProgress = false;
      });
  }

  /**
   * @param reached the daemon just answered: the failures a previous worker
   * kept are over, and must not be read back to back off again
   */
  start(reached = false): void {
    logger.info('Start');
    // chrome.alarms.create replaces any existing alarm with the same name,
    // so no need to clear first (chrome.alarms.clear is async and would race)
    this.isActive = true;
    this.isBackedOff = false;
    this.retryCount = 0;
    this.schedule(this.configuredPeriod());
    if (reached) {
      this.remember();
      this.recalled = Promise.resolve();
    } else {
      this.recalled = this.recall();
    }
  }

  backOff(): void {
    this.isBackedOff = true;
    this.remember();
    this.schedule(Math.max(DAEMON_BACKOFF_PERIOD_MINUTES, this.configuredPeriod()));
  }

  /** Takes up the failures where the previous worker left them */
  private async recall(): Promise<void> {
    if (!chrome.storage.session) return;
    try {
      const { [STATE_KEY]: state } = await storageGet<{ [STATE_KEY]?: DaemonState }>(
        STATE_KEY,
        'session'
      );
      if (!state || !this.isActive) return;
      this.retryCount = Number(state.retryCount) || 0;
      if (state.isBackedOff) this.backOff();
    } catch (err) {
      logger.warn('Could not read the earlier failures', err);
    }
  }

  private remember(): void {
    if (!chrome.storage.session) return;
    const state: DaemonState = { retryCount: this.retryCount, isBackedOff: this.isBackedOff };
    storageSet({ [STATE_KEY]: state }, 'session').catch((err) =>
      logger.warn('Could not keep the failures', err)
    );
  }

  private configuredPeriod(): number {
    // Clamp instead of skipping: a persisted sub-1000 value used to create no
    // alarm at all (and left any stale alarm running), silently killing badge
    // updates and notifications after the next alarm loss
    // Math.max(n, NaN) is NaN, which chrome.alarms.create rejects outright —
    // background polling would then never start at all
    const configured = Number(this.bgStore.requireConfig().backgroundUpdateInterval);
    const intervalMs = Math.max(
      MIN_BG_UPDATE_INTERVAL,
      Number.isFinite(configured) ? configured : BG_UPDATE_INTERVAL
    );
    // chrome.alarms survives service worker termination (MV3)
    // Minimum period is 1 minute
    return Math.max(1, intervalMs / 60000);
  }

  private schedule(periodInMinutes: number): void {
    chrome.alarms.create(ALARM_NAME, {
      delayInMinutes: periodInMinutes,
      periodInMinutes,
    });
    logger.info('Alarm created, period:', periodInMinutes, 'min');
  }
}

export { ALARM_NAME };
export default Daemon;
