import {
  compareStructural,
  makeAutoObservable,
  observable,
  observableRef,
  runInAction,
} from 'mobx';
import callApi from '../../../tools/callApi';
import parseServerAddress from '../../../tools/parseServerAddress';
import type { IRootStore } from '../../../stores/RootStore';
import type { IClientStore } from '../../../stores/ClientStore';
import type { NormalizedBandwidthGroup } from '../../../bg/SettingsService';
import {
  CONNECTION_KEYS,
  DAEMON_KEYS,
  NUMBERS,
  isDaemonKey,
  numberSpec,
  type GroupValue,
  type NumberKey,
  type NumberSpec,
  type SettingKey,
  type SettingValues,
} from './settingKeys';
import { formatNumber, isInRange, parseNumber, toShown, toStored } from './numberText';
import { getMessage } from '../../../tools/i18n';

const describe = (err: unknown): string => {
  const { name, message } = (err ?? {}) as Partial<Error>;
  return `${name || 'Error'}: ${message || getMessage('unexpectedError')}`;
};

const same = compareStructural;

/** Text sent exactly as typed: a space can be part of a login or a password */
const UNTRIMMED: ReadonlySet<SettingKey> = new Set<SettingKey>(['login', 'password']);

const toGroupValue = (group: NormalizedBandwidthGroup): GroupValue => ({
  name: group.name,
  down: group.speedLimitDownEnabled ? String(group.speedLimitDown) : '',
  up: group.speedLimitUpEnabled ? String(group.speedLimitUp) : '',
  honorsSessionLimits: group.honorsSessionLimits,
});

const toGroupOptions = ({ down, up, honorsSessionLimits }: GroupValue) => ({
  honorsSessionLimits,
  speedLimitDownEnabled: down !== '',
  // Left out when there is no limit, so the daemon keeps the last number
  ...(down === '' ? {} : { speedLimitDown: Number(down) }),
  speedLimitUpEnabled: up !== '',
  ...(up === '' ? {} : { speedLimitUp: Number(up) }),
});

/**
 * What the user changed on the settings page and has not saved yet.
 *
 * The page covers two stores, the extension's own config and the daemon, and
 * each used to save in its own way: at once, on blur, or through one of eight
 * Apply buttons. Every field now edits this draft, and one button saves it.
 *
 * Only the edits are held here. Anything untouched is read from its store, so
 * a setting changed from another client still shows up while the page is open.
 */
export default class SettingsDraft {
  /** Edited values; a number is kept as the text being typed */
  private edits = observable.map<SettingKey, unknown>([], { deep: false });
  /** The daemon's bandwidth groups: no store mirrors them */
  private storedGroups: NormalizedBandwidthGroup[] | null = null;

  saving = false;
  saved = false;
  error = '';

  constructor(private readonly rootStore: IRootStore) {
    makeAutoObservable<this, 'rootStore' | 'edits' | 'storedGroups'>(
      this,
      { rootStore: false, edits: false, storedGroups: observableRef },
      { autoBind: true }
    );
  }

  private get client(): IClientStore | undefined {
    return this.rootStore.client as IClientStore | undefined;
  }

  get settings() {
    return this.client?.settings;
  }

  stored<K extends SettingKey>(key: K): SettingValues[K] {
    if (key === 'groups') {
      return (this.storedGroups ?? []).map(toGroupValue) as SettingValues[K];
    }
    const config = this.rootStore.config;
    if (key === 'folders') {
      const folders = config?.folders ?? [];
      return folders.map(({ name, path }) => ({ name, path })) as SettingValues[K];
    }
    if (key === 'seedTimeLimits') {
      const rules = config?.seedTimeLimits ?? [];
      return rules.map(({ tracker, hours, enabled }) => ({
        tracker,
        hours,
        enabled,
      })) as SettingValues[K];
    }
    const source = isDaemonKey(key) ? this.settings : config;
    const value = (source as unknown as Partial<SettingValues> | undefined)?.[key];
    // A daemon older than 4.0 never reports its default trackers
    return (value ?? '') as SettingValues[K];
  }

  /** The value on screen. Use `text` for a number, which may be half typed. */
  value<K extends Exclude<SettingKey, NumberKey>>(key: K): SettingValues[K] {
    return (this.edits.has(key) ? this.edits.get(key) : this.stored(key)) as SettingValues[K];
  }

  set<K extends Exclude<SettingKey, NumberKey>>(key: K, value: SettingValues[K]): void {
    this.edit(key, value);
  }

  private shownText(key: NumberKey): string {
    const spec: NumberSpec = NUMBERS[key];
    return formatNumber(toShown(this.stored(key), spec));
  }

  text(key: NumberKey): string {
    return this.edits.has(key) ? (this.edits.get(key) as string) : this.shownText(key);
  }

  setText(key: NumberKey, text: string): void {
    this.edit(key, text);
  }

  step(key: NumberKey, direction: 1 | -1): void {
    const spec: NumberSpec = NUMBERS[key];
    const current = parseNumber(this.text(key), spec);
    const next = Number.isNaN(current) ? spec.min : current + direction * spec.step;
    this.edit(key, formatNumber(Math.min(spec.max, Math.max(spec.min, next))));
  }

  private edit(key: SettingKey, value: unknown): void {
    this.edits.set(key, value);
    // Typed back to what is stored: there is nothing left to save
    if (!this.isChanged(key)) this.edits.delete(key);
    this.saved = false;
    this.error = '';
  }

  isChanged(key: SettingKey): boolean {
    if (!this.edits.has(key)) return false;
    const edited = this.edits.get(key);
    const stored = numberSpec(key) ? this.shownText(key as NumberKey) : this.stored(key);
    return !same(edited, stored);
  }

  get changedKeys(): SettingKey[] {
    return [...this.edits.keys()].filter((key) => this.isChanged(key));
  }

  get dirty(): boolean {
    return this.changedKeys.length > 0;
  }

  /** Why the value cannot be saved, or an empty string */
  problem(key: SettingKey): string {
    // Only an edit can be refused: a stored value is not the user's mistake
    if (!this.isChanged(key)) return '';

    const spec = numberSpec(key);
    if (spec) {
      if (spec.gate && !this.value(spec.gate)) return '';
      if (isInRange(parseNumber(this.text(key as NumberKey), spec), spec)) return '';
      return getMessage(spec.integer ? 'numberRange' : 'numberRangeDecimal', [
        formatNumber(spec.min),
        formatNumber(spec.max),
      ]);
    }
    if (key === 'hostname') {
      return this.value('hostname').trim() ? '' : getMessage('addressMissing');
    }
    if (key === 'groups') {
      const valid = this.value('groups').every(
        (group) => /^\d*$/.test(group.down) && /^\d*$/.test(group.up)
      );
      return valid ? '' : getMessage('groupSpeedInvalid');
    }
    return '';
  }

  get blocked(): boolean {
    return this.changedKeys.some((key) => this.problem(key) !== '');
  }

  /** Splits a pasted URL or host:port pair over the fields it belongs to */
  normalizeAddress(): void {
    if (!this.isChanged('hostname')) return;
    const { hostname, port, ssl, pathname } = parseServerAddress(this.value('hostname'));
    this.set('hostname', hostname);
    if (port !== undefined) this.setText('port', String(port));
    if (ssl !== undefined) this.set('ssl', ssl);
    if (pathname !== undefined) this.set('pathname', pathname);
  }

  discard(): void {
    this.edits.clear();
    this.error = '';
  }

  private clearSaved(key: SettingKey, sent: unknown): void {
    // Typed over while the save was running: that edit is not saved yet
    if (same(this.edits.get(key), sent)) this.edits.delete(key);
  }

  /** What to write for a key, or undefined when a hidden field holds nonsense */
  private outgoing(key: SettingKey): unknown {
    const edited = this.edits.get(key);
    const spec = numberSpec(key);
    if (!spec) return typeof edited === 'string' && !UNTRIMMED.has(key) ? edited.trim() : edited;
    // Its switch off, the field is hidden, and writing it would turn the
    // switch back on at the daemon
    if (spec.gate && !this.value(spec.gate)) return undefined;
    const value = parseNumber(edited as string, spec);
    return isInRange(value, spec) ? toStored(value, spec) : undefined;
  }

  /**
   * Saves every edit. Resolves to whether all of it worked; what failed stays
   * in the draft, with the first reason in `error`.
   *
   * @param verify check the connection even when its settings did not change
   */
  async save(verify = false): Promise<boolean> {
    if (this.saving) return false;
    this.normalizeAddress();
    if (this.blocked) return false;

    const keys = this.changedKeys;
    this.saving = true;
    this.saved = false;
    this.error = '';

    try {
      // The daemon first: once the connection changes, these edits would go to
      // a server they were not made for
      await this.saveDaemon(keys);
      await this.saveConfig(keys, verify);
    } finally {
      runInAction(() => {
        this.saving = false;
        this.saved = this.error === '';
      });
    }
    return this.saved;
  }

  private fail(err: unknown): void {
    this.error ||= describe(err);
  }

  private async saveDaemon(keys: SettingKey[]): Promise<void> {
    const client = this.client;
    if (!client) return;

    for (const key of DAEMON_KEYS) {
      if (!keys.includes(key)) continue;
      const sent = this.edits.get(key);
      const value = this.outgoing(key);
      const setter = `set${key[0].toUpperCase()}${key.slice(1)}`;
      try {
        if (value !== undefined) {
          await (client as unknown as Record<string, (value: unknown) => Promise<unknown>>)[setter](
            value
          );
        }
        this.clearSaved(key, sent);
      } catch (err) {
        this.fail(err);
      }
    }

    if (keys.includes('groups')) await this.saveGroups(client);
  }

  private async saveGroups(client: IClientStore): Promise<void> {
    const sent = this.value('groups');
    const before = this.stored('groups');
    try {
      for (const group of sent) {
        if (before.some((other) => same(other, group))) continue;
        // An upsert keyed by name: creating and editing are the same call
        await client.setSessionGroup(group.name, toGroupOptions(group));
      }
      await this.loadGroups();
      this.clearSaved('groups', sent);
    } catch (err) {
      this.fail(err);
    }
  }

  private async saveConfig(keys: SettingKey[], verify: boolean): Promise<void> {
    const patch: Record<string, unknown> = {};
    const sent = new Map<SettingKey, unknown>();
    for (const key of keys) {
      if (isDaemonKey(key) || key === 'groups') continue;
      sent.set(key, this.edits.get(key));
      const value = this.outgoing(key);
      if (value !== undefined) patch[key] = value;
    }

    try {
      // One write: each one is broadcast to every open page and makes the
      // background rebuild its client, its rules and its menus
      if (Object.keys(patch).length) await this.rootStore.config?.setOptions(patch);
      sent.forEach((value, key) => this.clearSaved(key, value));

      if (verify || Object.keys(patch).some((key) => CONNECTION_KEYS.has(key as SettingKey))) {
        // Straight to the background, not through the mirror: a missing mirror
        // would skip the check and report an unverified connection as good
        await callApi({ action: 'updateSettings' });
        await (this.rootStore as unknown as { syncClient?: () => Promise<void> }).syncClient?.();
      }
    } catch (err) {
      this.fail(err);
    }
  }

  async loadGroups(): Promise<void> {
    const groups = await this.client?.getGroups();
    // Checked, not cast: a wrong shape would take the whole page down
    if (!Array.isArray(groups)) throw new Error(getMessage('unexpectedError'));
    runInAction(() => {
      this.storedGroups = groups;
    });
  }

  get groupsLoaded(): boolean {
    return this.storedGroups !== null;
  }
}
