import { describe, it, expect, vi, beforeEach } from 'vitest';
import { runInAction } from 'mobx';

const callApi = vi.hoisted(() => vi.fn());
vi.mock('../../../../tools/callApi', () => ({ default: callApi }));

import SettingsDraft from '../SettingsDraft';
import { SETTING_DESCRIPTORS } from '../../../../protocol/settings';
import fakeStore from './fakeStore';

/**
 * A limit is only on screen while its switch is on. Writing the value also
 * switches it on, on the daemon (the `enables` of the settings table), so a
 * value typed while the switch was on, then left behind when the user turned
 * the switch back off, turns the queue on again when saved.
 */

beforeEach(() => {
  vi.clearAllMocks();
  callApi.mockResolvedValue(undefined);
});

/** The fake daemon, with the companion flag the real service forces on */
function setup() {
  const store = fakeStore({ settings: { downloadQueueEnabled: false, downloadQueueSize: 5 } });
  const original = store.client.setDownloadQueueSize;
  store.client.setDownloadQueueSize = vi.fn(async (value: unknown) => {
    await original(value);
    runInAction(() => Object.assign(store.daemon.settings!, { downloadQueueEnabled: true }));
  });
  return { ...store, draft: new SettingsDraft(store.rootStore) };
}

describe('SettingsDraft — a limit left behind its switch', () => {
  it('is how the daemon is told to write the size', () => {
    expect(SETTING_DESCRIPTORS.setDownloadQueueSize.enables).toBe('download-queue-enabled');
  });

  it('does not switch the queue back on', async () => {
    const { draft, daemon } = setup();
    draft.set('downloadQueueEnabled', true);
    draft.setText('downloadQueueSize', '8');
    // Changed their mind: the switch is off again, the size field is gone
    draft.set('downloadQueueEnabled', false);

    expect(await draft.save()).toBe(true);
    expect(daemon.settings!.downloadQueueEnabled).toBe(false);
  });
});
