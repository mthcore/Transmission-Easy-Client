import { describe, it, expect, vi } from 'vitest';

vi.mock('../../../../tools/callApi', () => ({ default: vi.fn(() => Promise.resolve()) }));

import SettingsDraft from '../SettingsDraft';
import fakeStore from './fakeStore';

/**
 * parseNumber takes a comma as the decimal point. In a field that only takes
 * whole numbers, '1,000' is a thousand written the English way, never 1.0: it
 * is saved as 1, silently, where it should be refused or read as 1000.
 */

describe('numberText — a thousands separator in a whole number', () => {
  it.each(['1,000', '1.000'])('does not save "%s" peers as 1', async (text) => {
    const store = fakeStore();
    const draft = new SettingsDraft(store.rootStore);
    draft.setText('peerLimitGlobal', text);

    await draft.save();

    expect(store.sent).not.toContainEqual(['peerLimitGlobal', 1]);
  });
});
