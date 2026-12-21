import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../tools/callApi', () => ({ default: vi.fn(() => Promise.resolve()) }));

import SettingsDraft from '../SettingsDraft';
import { SECTIONS, panelKeys, searchSections } from '../sections';
import { CONNECTION_KEYS, DAEMON_KEYS, NUMBERS, type SettingKey } from '../settingKeys';
import fakeStore from './fakeStore';

/** The chrome mock answers a message with its own key */

const draftOf = (overrides?: Parameters<typeof fakeStore>[0]) =>
  new SettingsDraft(fakeStore(overrides).rootStore);

const allKeys = (draft: SettingsDraft): SettingKey[] =>
  SECTIONS.flatMap((section) => section.panels?.(draft) ?? []).flatMap(panelKeys);

describe('sections — pass 2', () => {
  it('puts every daemon setting and every number on some page, for the newest daemon', () => {
    const keys = allKeys(draftOf());
    for (const key of [...DAEMON_KEYS, ...Object.keys(NUMBERS), ...CONNECTION_KEYS]) {
      // Replaced by the order of both protocols on 4.1
      if (key === 'utpEnabled') continue;
      expect(keys).toContain(key);
    }
  });

  it('counts each setting on one page only', () => {
    const keys = allKeys(draftOf());
    expect(keys).toHaveLength(new Set(keys).size);
  });

  it('finds a setting by the label of its row, whatever the case and accents', () => {
    const results = searchSections('PEERPORT', draftOf());
    expect(results.map((result) => result.section.path)).toEqual(['/network']);
    expect(results[0].panels[0].rows!.map((row) => row.label)).toContain('peerPort');
  });

  it('does not offer a row the switch above hides', () => {
    const draft = draftOf({ config: { authenticationRequired: false } });
    const results = searchSections('DLG_SETTINGS_4_CONN_16', draft);
    expect(results).toEqual([]);
  });

  it('finds no daemon setting while the daemon is away, but the rules by tracker', () => {
    const draft = draftOf({ settings: null });
    expect(searchSections('dhtEnabled', draft)).toEqual([]);
    expect(searchSections('seedTimeTitle', draft).map((r) => r.section.path)).toEqual(['/seeding']);
  });

  it('finds a whole tool by one of its keywords', () => {
    const results = searchSections('optGetFromCloud', draftOf());
    expect(results).toEqual([
      { section: expect.objectContaining({ path: '/backup' }), panels: [] },
    ]);
  });
});
