import getLogger from '../tools/getLogger';
import { storageGet, storageSet } from '../tools/chromeStorage';
import { announceHost, isSeedTimeRule, seedTimeLimitFor } from '../tools/seedTimeRules';
import { SEED_TIME_CHECK_INTERVAL } from '../constants';
import type TransmissionTransport from './TransmissionTransport';
import type { SeedTimeRule } from '../types/seedTimeLimit';

const logger = getLogger('SeedTimeLimit');

/**
 * Torrents a rule already stopped, by server URL then hash. Local and '_'
 * prefixed, so never part of a backup: it describes one daemon's torrents.
 */
const STOPPED_KEY = '_seedTimeStopped';

/** Seeding, or waiting in the seed queue */
const SEEDING_STATUSES = new Set([5, 6]);

interface SeedingTorrent {
  hash: string;
  name: string;
  status: number;
  secondsSeeding: number;
  hosts: string[];
}

export interface SeedTimeNotifier {
  seedTimeLimitNotify: (names: string[]) => void;
}

/**
 * Stops finished torrents once they have seeded for the time a rule sets for
 * their tracker.
 *
 * Each torrent is stopped once. A torrent the user starts again afterwards is
 * theirs: it is remembered as stopped and never stopped a second time, which
 * is what makes a rule safe to leave on. The check rides on the existing poll
 * and runs at most every SEED_TIME_CHECK_INTERVAL, so it needs the browser
 * running and is minutes, not seconds, late.
 */
class SeedTimeLimitService {
  private lastCheck = 0;
  private lastRules = '';
  private running: Promise<string[]> | null = null;

  constructor(
    private transport: TransmissionTransport,
    private getRules: () => SeedTimeRule[],
    private notifier: SeedTimeNotifier
  ) {}

  /** Run a check if one is due; resolves with the names of the torrents stopped */
  check(): Promise<string[]> {
    // A malformed rule (a hand-edited storage entry) is ignored, not applied
    const rules = this.getRules().filter((rule) => isSeedTimeRule(rule) && rule.enabled);
    if (!rules.length) return Promise.resolve([]);
    if (this.running) return this.running;
    // A rule just added or changed is applied now, not one interval later
    const signature = JSON.stringify(rules);
    if (signature === this.lastRules && Date.now() - this.lastCheck < SEED_TIME_CHECK_INTERVAL) {
      return Promise.resolve([]);
    }
    this.lastCheck = Date.now();
    this.lastRules = signature;
    this.running = this.enforce(rules)
      .catch((err: unknown) => {
        // Tried again at the next poll, not one interval later
        this.lastCheck = 0;
        throw err;
      })
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  /** How many torrents a rule would stop at once if saved now */
  async preview(rule: SeedTimeRule): Promise<number> {
    if (!isSeedTimeRule(rule)) throw new Error('Invalid seed time rule');
    const [torrents, stopped] = await Promise.all([this.census(), this.readStopped()]);
    return this.due(torrents, [{ ...rule, enabled: true }], stopped).length;
  }

  /** Tracker hosts of the daemon's torrents, for the options page to offer */
  async getTrackerHosts(): Promise<string[]> {
    const torrents = await this.census();
    const hosts = new Set<string>();
    for (const torrent of torrents) torrent.hosts.forEach((host) => hosts.add(host));
    return Array.from(hosts).sort((a, b) => a.localeCompare(b));
  }

  private async enforce(rules: SeedTimeRule[]): Promise<string[]> {
    const [torrents, stopped] = await Promise.all([this.census(), this.readStopped()]);
    const due = this.due(torrents, rules, stopped);

    if (due.length) {
      // Hashes, not ids: numeric ids are reassigned when the daemon restarts
      await this.transport.sendAction({
        method: 'torrent-stop',
        arguments: { ids: due.map((torrent) => torrent.hash) },
      });
      due.forEach((torrent) => stopped.add(torrent.hash));
      logger.info(`Stopped ${due.length} torrent(s) past their seed time limit`);
    }

    // Forget torrents the daemon no longer has, so the list stays bounded
    const present = new Set(torrents.map((torrent) => torrent.hash));
    const kept = Array.from(stopped).filter((hash) => present.has(hash));
    if (due.length || kept.length !== stopped.size) await this.writeStopped(kept);

    const names = due.map((torrent) => torrent.name);
    if (names.length) this.notifier.seedTimeLimitNotify(names);
    return names;
  }

  private due(
    torrents: SeedingTorrent[],
    rules: SeedTimeRule[],
    stopped: Set<string>
  ): SeedingTorrent[] {
    return torrents.filter((torrent) => {
      if (!SEEDING_STATUSES.has(torrent.status) || stopped.has(torrent.hash)) return false;
      const limit = seedTimeLimitFor(torrent.hosts, rules);
      return limit !== null && torrent.secondsSeeding >= limit;
    });
  }

  private async census(): Promise<SeedingTorrent[]> {
    const response = await this.transport.sendAction({
      method: 'torrent-get',
      arguments: { fields: ['hashString', 'name', 'status', 'secondsSeeding', 'trackers'] },
    });
    const list = (response.arguments as { torrents?: unknown }).torrents;
    if (!Array.isArray(list)) throw new Error('Invalid torrent-get response');

    const result: SeedingTorrent[] = [];
    for (const entry of list as Record<string, unknown>[]) {
      const hash = entry.hashString;
      const status = entry.status;
      const seconds = entry.secondsSeeding ?? entry.seconds_seeding;
      // A torrent whose fields are not what a daemon sends is skipped, never
      // stopped on a guess
      if (typeof hash !== 'string' || !hash) continue;
      if (typeof status !== 'number' || typeof seconds !== 'number') continue;
      const hosts = new Set<string>();
      if (Array.isArray(entry.trackers)) {
        for (const tracker of entry.trackers as { announce?: unknown }[]) {
          const host =
            typeof tracker?.announce === 'string' ? announceHost(tracker.announce) : null;
          if (host) hosts.add(host);
        }
      }
      result.push({
        hash: hash.toLowerCase(),
        name: typeof entry.name === 'string' ? entry.name : hash,
        status,
        secondsSeeding: seconds,
        hosts: Array.from(hosts),
      });
    }
    return result;
  }

  private async readStopped(): Promise<Set<string>> {
    const data = await storageGet<Record<string, unknown>>(STOPPED_KEY);
    const byServer = data[STOPPED_KEY];
    const list =
      typeof byServer === 'object' && byServer !== null
        ? (byServer as Record<string, unknown>)[this.transport.url]
        : undefined;
    return new Set(
      Array.isArray(list) ? list.filter((hash): hash is string => typeof hash === 'string') : []
    );
  }

  private async writeStopped(hashes: string[]): Promise<void> {
    const data = await storageGet<Record<string, unknown>>(STOPPED_KEY);
    const current = data[STOPPED_KEY];
    const byServer: Record<string, unknown> =
      typeof current === 'object' && current !== null ? { ...current } : {};
    if (hashes.length) byServer[this.transport.url] = hashes;
    else delete byServer[this.transport.url];
    await storageSet({ [STOPPED_KEY]: byServer });
  }
}

export default SeedTimeLimitService;
