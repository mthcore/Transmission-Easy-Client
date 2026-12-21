import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runInAction } from 'mobx';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('../../../../tools/callApi', () => ({ default: callApi }));

import SettingsDraft from '../SettingsDraft';
import fakeStore from './fakeStore';

/**
 * One draft for two stores. What it must never do is lose an edit, send one the
 * user did not make, or say it saved something it did not.
 */

beforeEach(() => {
  vi.clearAllMocks();
  callApi.mockResolvedValue(undefined);
});

function setup(overrides?: Parameters<typeof fakeStore>[0]) {
  const store = fakeStore(overrides);
  return { ...store, draft: new SettingsDraft(store.rootStore) };
}

describe('SettingsDraft — editing', () => {
  it('writes nothing until it is saved', () => {
    const { draft, setOptions, sent } = setup();
    draft.set('showFreeSpace', false);
    draft.set('dhtEnabled', false);

    expect(draft.changedKeys).toEqual(['showFreeSpace', 'dhtEnabled']);
    expect(setOptions).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
  });

  it('is clean again once a value is put back', () => {
    const { draft } = setup();
    draft.set('dhtEnabled', false);
    draft.set('dhtEnabled', true);
    draft.setText('peerPort', '1');
    draft.setText('peerPort', '51413');

    expect(draft.dirty).toBe(false);
  });

  it('shows what another client changed, but keeps what is being typed', () => {
    const { draft, daemon } = setup();
    draft.set('incompleteDir', '/mine');
    runInAction(() => {
      daemon.settings!.incompleteDir = '/theirs';
      daemon.settings!.dhtEnabled = false;
    });

    expect(draft.value('incompleteDir')).toBe('/mine');
    expect(draft.value('dhtEnabled')).toBe(false);
  });

  it('forgets every edit on cancel', () => {
    const { draft } = setup();
    draft.set('theme', 'dark');
    draft.setText('port', 'abc');
    draft.discard();

    expect(draft.dirty).toBe(false);
    expect(draft.value('theme')).toBe('system');
    expect(draft.text('port')).toBe('9091');
  });

  it('reads a setting an old daemon does not report as empty', () => {
    const { draft } = setup({ settings: { defaultTrackers: undefined } });

    expect(draft.value('defaultTrackers')).toBe('');
    expect(draft.dirty).toBe(false);
  });
});

describe('SettingsDraft — numbers', () => {
  it('shows intervals in seconds and minutes, and stores milliseconds', async () => {
    const { draft, setOptions } = setup();
    expect(draft.text('uiUpdateInterval')).toBe('1');
    expect(draft.text('backgroundUpdateInterval')).toBe('2');

    draft.setText('uiUpdateInterval', '2,5');
    draft.setText('backgroundUpdateInterval', '3');
    await draft.save();

    expect(setOptions).toHaveBeenCalledExactlyOnceWith({
      uiUpdateInterval: 2500,
      backgroundUpdateInterval: 180000,
    });
  });

  it.each(['', '0', '65536', '1.5', '1e3', '-1', 'abc'])('refuses the port "%s"', async (text) => {
    const { draft, setOptions } = setup();
    draft.setText('port', text);

    expect(draft.problem('port')).not.toBe('');
    expect(draft.blocked).toBe(true);
    expect(await draft.save()).toBe(false);
    expect(setOptions).not.toHaveBeenCalled();
    expect(draft.text('port')).toBe(text);
  });

  it('takes 0 as a ratio: stop seeding at once', async () => {
    const { draft, sent } = setup();
    draft.setText('seedRatioLimit', '0');
    await draft.save();

    expect(sent).toEqual([['seedRatioLimit', 0]]);
  });

  it('steps within its bounds, without float noise', () => {
    const { draft } = setup();
    draft.step('seedRatioLimit', 1);
    draft.step('seedRatioLimit', 1);
    expect(draft.text('seedRatioLimit')).toBe('2.2');

    draft.setText('peerPort', '65535');
    draft.step('peerPort', 1);
    expect(draft.text('peerPort')).toBe('65535');
  });

  it('does not let a field nobody sees block the save', async () => {
    const { draft, sent } = setup();
    draft.setText('downloadQueueSize', '');
    expect(draft.blocked).toBe(true);
    draft.set('downloadQueueEnabled', false);
    expect(draft.blocked).toBe(false);

    expect(await draft.save()).toBe(true);
    expect(sent).toEqual([['downloadQueueEnabled', false]]);
    expect(draft.dirty).toBe(false);
  });
});

describe('SettingsDraft — saving', () => {
  it('sends a value before the switch that puts it to use', async () => {
    const { draft, sent } = setup();
    draft.set('scriptTorrentAddedEnabled', true);
    draft.set('scriptTorrentAddedFilename', ' /added.sh ');
    await draft.save();

    expect(sent).toEqual([
      ['scriptTorrentAddedFilename', '/added.sh'],
      ['scriptTorrentAddedEnabled', true],
    ]);
  });

  it('writes the extension settings in one go', async () => {
    const { draft, setOptions } = setup();
    draft.set('theme', 'dark');
    draft.set('showFreeSpace', false);
    expect(await draft.save()).toBe(true);

    expect(setOptions).toHaveBeenCalledExactlyOnceWith({ theme: 'dark', showFreeSpace: false });
    expect(draft.saved).toBe(true);
    expect(draft.dirty).toBe(false);
    // Nothing about the connection changed, so there is nothing to check
    expect(callApi).not.toHaveBeenCalled();
  });

  it('keeps what the server refused, and says why, but saves the rest', async () => {
    const { draft, client } = setup();
    client.setPeerPort.mockRejectedValueOnce(new Error('denied'));
    draft.setText('peerPort', '6000');
    draft.set('dhtEnabled', false);
    draft.set('theme', 'dark');

    expect(await draft.save()).toBe(false);
    expect(draft.changedKeys).toEqual(['peerPort']);
    expect(draft.error).toBe('Error: denied');
    expect(draft.saved).toBe(false);
  });

  it('keeps an edit made while it was saving', async () => {
    const { draft, client } = setup();
    let finish!: () => void;
    client.setIncompleteDir.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    draft.set('incompleteDir', '/one');
    const saving = draft.save();
    draft.set('incompleteDir', '/two');
    finish();
    await saving;

    expect(draft.value('incompleteDir')).toBe('/two');
    expect(draft.changedKeys).toEqual(['incompleteDir']);
  });

  it('never saves twice at once', async () => {
    const { draft, setOptions } = setup();
    draft.set('theme', 'dark');
    const first = draft.save();

    expect(await draft.save()).toBe(false);
    await first;
    expect(setOptions).toHaveBeenCalledTimes(1);
  });

  it('keeps the spaces of a password', async () => {
    const { draft, setOptions } = setup();
    draft.set('password', ' a b ');
    await draft.save();

    expect(setOptions).toHaveBeenCalledWith({ password: ' a b ' });
  });
});

describe('SettingsDraft — the connection', () => {
  it('is checked with the background once it changed, after it was saved', async () => {
    const { draft, setOptions, syncClient } = setup();
    draft.set('hostname', 'other.host');
    await draft.save();

    expect(callApi).toHaveBeenCalledWith({ action: 'updateSettings' });
    expect(setOptions.mock.invocationCallOrder[0]).toBeLessThan(
      callApi.mock.invocationCallOrder[0]
    );
    expect(syncClient).toHaveBeenCalled();
  });

  it('is saved even when the server does not answer, so it can be corrected', async () => {
    callApi.mockRejectedValue(new Error('Failed to fetch'));
    const { draft, config } = setup();
    draft.set('password', 'wrong');

    expect(await draft.save()).toBe(false);
    expect(config.password).toBe('wrong');
    expect(draft.error).toContain('Failed to fetch');
  });

  it('can be checked without any change', async () => {
    const { draft, setOptions } = setup();
    expect(await draft.save(true)).toBe(true);

    expect(setOptions).not.toHaveBeenCalled();
    expect(callApi).toHaveBeenCalledWith({ action: 'updateSettings' });
  });

  it('sends the server its settings before pointing at another one', async () => {
    const { draft, client, setOptions } = setup();
    draft.set('hostname', 'other.host');
    draft.set('dhtEnabled', false);
    await draft.save();

    expect(client.setDhtEnabled.mock.invocationCallOrder[0]).toBeLessThan(
      setOptions.mock.invocationCallOrder[0]
    );
  });

  it('spreads a pasted URL over the fields', async () => {
    const { draft, setOptions } = setup();
    draft.set('hostname', 'http://other.host:8080');
    await draft.save();

    expect(setOptions).toHaveBeenCalledWith({ hostname: 'other.host', port: 8080, ssl: false });
  });

  it('refuses an empty address', async () => {
    const { draft } = setup();
    draft.set('hostname', '  ');

    expect(draft.problem('hostname')).toBe('addressMissing');
    expect(await draft.save()).toBe(false);
  });
});

describe('SettingsDraft — bandwidth groups', () => {
  it('sends only the groups that changed, an empty speed meaning no limit', async () => {
    const { draft, client } = setup();
    await draft.loadGroups();
    const [slow] = draft.value('groups');
    expect(slow).toEqual({ name: 'slow', down: '100', up: '', honorsSessionLimits: true });

    draft.set('groups', [slow, { name: 'new', down: '', up: '20', honorsSessionLimits: false }]);
    await draft.save();

    expect(client.setSessionGroup).toHaveBeenCalledExactlyOnceWith('new', {
      honorsSessionLimits: false,
      speedLimitDownEnabled: false,
      speedLimitUpEnabled: true,
      speedLimitUp: 20,
    });
    expect(draft.dirty).toBe(false);
  });

  it('refuses a speed that is not a whole number', async () => {
    const { draft } = setup();
    await draft.loadGroups();
    draft.set('groups', [{ ...draft.value('groups')[0], down: '1.5' }]);

    expect(draft.problem('groups')).toBe('groupSpeedInvalid');
    expect(draft.blocked).toBe(true);
  });

  it('refuses an answer that is not a list', async () => {
    const { draft, client } = setup();
    client.getGroups.mockResolvedValueOnce(undefined as never);

    await expect(draft.loadGroups()).rejects.toThrow('unexpectedError');
    expect(draft.groupsLoaded).toBe(false);
  });
});
