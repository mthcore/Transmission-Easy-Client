import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runInAction } from 'mobx';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('../../../../tools/callApi', () => ({ default: callApi }));

import SettingsDraft from '../SettingsDraft';
import fakeStore from './fakeStore';

beforeEach(() => {
  vi.clearAllMocks();
  callApi.mockResolvedValue(undefined);
});

function setup(overrides?: Parameters<typeof fakeStore>[0]) {
  const store = fakeStore(overrides);
  return { ...store, draft: new SettingsDraft(store.rootStore) };
}

describe('SettingsDraft — numbers', () => {
  it('is clean again once the shown value is typed back', () => {
    const { draft } = setup();
    draft.setText('peerLimitGlobal', '201');
    expect(draft.dirty).toBe(true);
    draft.setText('peerLimitGlobal', '200');
    expect(draft.dirty).toBe(false);
  });

  it('steps from the minimum when the text is not a number', () => {
    const { draft } = setup();
    draft.setText('peerLimitPerTorrent', 'abc');
    draft.step('peerLimitPerTorrent', 1);
    expect(draft.text('peerLimitPerTorrent')).toBe('1');
  });

  it('steps a value under the minimum back up to it', () => {
    const { draft } = setup();
    draft.setText('uiUpdateInterval', '0,05');
    draft.step('uiUpdateInterval', -1);
    expect(draft.text('uiUpdateInterval')).toBe('0.1');
  });

  it('shows an interval stored under the minimum at the minimum, and leaves it alone', async () => {
    const { draft, setOptions } = setup({ config: { uiUpdateInterval: 20 } });
    expect(draft.text('uiUpdateInterval')).toBe('0.1');
    expect(draft.dirty).toBe(false);
    draft.set('theme', 'dark');
    await draft.save();
    expect(setOptions).toHaveBeenCalledExactlyOnceWith({ theme: 'dark' });
  });

  it('stores what is typed with a comma in the unit of storage', async () => {
    const { draft, setOptions } = setup();
    draft.setText('uiUpdateInterval', ' 0,5 ');
    await draft.save();
    expect(setOptions).toHaveBeenCalledExactlyOnceWith({ uiUpdateInterval: 500 });
  });

  it('refuses minutes that are not whole, and a negative ratio', () => {
    const { draft } = setup();
    draft.setText('backgroundUpdateInterval', '1,5');
    draft.setText('seedRatioLimit', '-1');
    expect(draft.problem('backgroundUpdateInterval')).not.toBe('');
    expect(draft.problem('seedRatioLimit')).not.toBe('');
    expect(draft.blocked).toBe(true);
  });

  it('accepts the upper bounds and refuses past them', () => {
    const { draft } = setup();
    draft.setText('backgroundUpdateInterval', '1440');
    draft.setText('uiUpdateInterval', '3600');
    draft.setText('queueStalledMinutes', String(365 * 24 * 60));
    expect(draft.blocked).toBe(false);
    draft.setText('diskLowPercent', '100');
    expect(draft.problem('diskLowPercent')).not.toBe('');
  });

  it('follows a value the daemon changed while nothing is typed', () => {
    const { draft, daemon } = setup();
    runInAction(() => {
      daemon.settings!.seedRatioLimit = 1.25;
    });
    expect(draft.text('seedRatioLimit')).toBe('1.25');
    expect(draft.dirty).toBe(false);
  });

  it('is clean again once another client saved the value being typed', () => {
    const { draft, daemon } = setup();
    draft.setText('peerPort', '6881');
    runInAction(() => {
      daemon.settings!.peerPort = 6881;
    });
    expect(draft.isChanged('peerPort')).toBe(false);
    expect(draft.dirty).toBe(false);
  });
});

describe('SettingsDraft — text', () => {
  it('saves a path trimmed, and a login as typed', async () => {
    const { draft, setOptions } = setup();
    draft.set('pathname', ' /rpc ');
    draft.set('login', ' me ');
    await draft.save();
    expect(setOptions).toHaveBeenCalledExactlyOnceWith({ pathname: '/rpc', login: ' me ' });
  });

  it('keeps a hostname typed with spaces as a change only until it is tidied', async () => {
    const { draft, setOptions } = setup();
    draft.set('hostname', '  nas.local  ');
    expect(draft.dirty).toBe(true);
    draft.normalizeAddress();
    expect(draft.dirty).toBe(false);
    expect(await draft.save()).toBe(true);
    expect(setOptions).not.toHaveBeenCalled();
  });

  it('refuses an address of spaces only', async () => {
    const { draft } = setup();
    draft.set('hostname', '   ');
    expect(await draft.save()).toBe(false);
    expect(draft.problem('hostname')).not.toBe('');
  });

  it('spreads a pasted IPv6 URL over the fields', () => {
    const { draft } = setup();
    draft.set('hostname', 'http://[fd00::2]:9092/transmission/web/');
    draft.normalizeAddress();
    expect(draft.value('hostname')).toBe('fd00::2');
    expect(draft.text('port')).toBe('9092');
    expect(draft.value('ssl')).toBe(false);
    expect(draft.value('pathname')).toBe('/transmission/rpc');
  });

  it('keeps the port when a pasted URL does not name one', () => {
    const { draft } = setup();
    draft.set('hostname', 'https://nas.example');
    draft.normalizeAddress();
    expect(draft.value('hostname')).toBe('nas.example');
    expect(draft.text('port')).toBe('9091');
  });

  it('leaves the other fields alone when the address was not edited', () => {
    const { draft } = setup({ config: { hostname: 'http://odd:1' } });
    draft.normalizeAddress();
    expect(draft.dirty).toBe(false);
  });
});

describe('SettingsDraft — discard and save state', () => {
  it('forgets the error with the edits', async () => {
    const { draft, client } = setup();
    client.setDhtEnabled.mockRejectedValueOnce(new Error('refused'));
    draft.set('dhtEnabled', false);
    expect(await draft.save()).toBe(false);
    expect(draft.error).toContain('refused');
    draft.discard();
    expect(draft.error).toBe('');
    expect(draft.dirty).toBe(false);
  });

  it('says it saved nothing wrong when there was nothing to save', async () => {
    const { draft, setOptions, sent } = setup();
    expect(await draft.save()).toBe(true);
    expect(setOptions).not.toHaveBeenCalled();
    expect(sent).toEqual([]);
    expect(callApi).not.toHaveBeenCalled();
  });

  it('a new edit takes away the saved state', async () => {
    const { draft } = setup();
    draft.set('theme', 'dark');
    await draft.save();
    expect(draft.saved).toBe(true);
    draft.set('theme', 'light');
    expect(draft.saved).toBe(false);
  });

  it('keeps every config edit when the storage write fails, with the reason', async () => {
    const { draft, setOptions } = setup();
    setOptions.mockRejectedValueOnce(new Error('QUOTA_BYTES'));
    draft.set('theme', 'dark');
    draft.set('showSpeedGraph', false);
    expect(await draft.save()).toBe(false);
    expect(draft.changedKeys).toEqual(['theme', 'showSpeedGraph']);
    expect(draft.error).toContain('QUOTA_BYTES');
  });

  it('does not check the connection for a display setting', async () => {
    const { draft } = setup();
    draft.set('layout', 'modern');
    await draft.save();
    expect(callApi).not.toHaveBeenCalled();
  });

  it('writes no daemon setting when there is no daemon', async () => {
    const { draft, setOptions } = setup({ settings: null });
    draft.set('theme', 'dark');
    expect(await draft.save()).toBe(true);
    expect(setOptions).toHaveBeenCalledOnce();
  });
});

describe('SettingsDraft — lists', () => {
  it('saves folders as a new list, in the new order', async () => {
    const { draft, setOptions } = setup();
    const [films, series] = draft.value('folders');
    draft.set('folders', [series, films]);
    await draft.save();
    expect(setOptions).toHaveBeenCalledExactlyOnceWith({
      folders: [
        { name: '', path: '/data/series' },
        { name: 'Films', path: '/data/films' },
      ],
    });
  });

  it('is clean once a folder moved back to its place', () => {
    const { draft } = setup();
    const [films, series] = draft.value('folders');
    draft.set('folders', [series, films]);
    draft.set('folders', [films, series]);
    expect(draft.dirty).toBe(false);
  });

  it('saves an emptied rule list', async () => {
    const { draft, setOptions } = setup();
    draft.set('seedTimeLimits', []);
    await draft.save();
    expect(setOptions).toHaveBeenCalledExactlyOnceWith({ seedTimeLimits: [] });
  });

  it('turns an emptied group speed into no limit, keeping the other', async () => {
    const { draft, client } = setup();
    await draft.loadGroups();
    draft.set('groups', [{ name: 'slow', down: '', up: '20', honorsSessionLimits: false }]);
    expect(await draft.save()).toBe(true);
    expect(client.setSessionGroup).toHaveBeenCalledExactlyOnceWith('slow', {
      honorsSessionLimits: false,
      speedLimitDownEnabled: false,
      speedLimitUpEnabled: true,
      speedLimitUp: 20,
    });
    expect(draft.value('groups')).toEqual([
      { name: 'slow', down: '', up: '20', honorsSessionLimits: false },
    ]);
    expect(draft.dirty).toBe(false);
  });

  it('keeps the groups edit when the daemon refuses it', async () => {
    const { draft, client } = setup();
    await draft.loadGroups();
    client.setSessionGroup.mockRejectedValueOnce(new Error('nope'));
    draft.set('groups', [{ name: 'fast', down: '1', up: '', honorsSessionLimits: true }]);
    // Groups that already exist are kept as they are: there is no delete call
    expect(await draft.save()).toBe(false);
    expect(draft.isChanged('groups')).toBe(true);
  });
});
