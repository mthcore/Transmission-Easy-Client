import { describe, it, expect, vi } from 'vitest';
import SettingsService from '../SettingsService';
import type TransmissionTransport from '../TransmissionTransport';

/**
 * Pins a defect that was fixed: it must not come back.
 */

describe('SettingsService.setGroup — wire key for honoring session limits', () => {
  it('sends honorsSessionLimits, the key the Transmission RPC spec names', async () => {
    // rpc-spec.md 4.8.1 (group-set): `honorsSessionLimits` | boolean.
    // The daemon ignores an unknown key, so the checkbox silently does nothing.
    // getGroups reads g.honorsSessionLimits, and TorrentService's torrent-set
    // already uses the camelCase name.
    const sendAction = vi.fn(() => Promise.resolve({ result: 'success', arguments: {} }));
    const transport = { sendAction, rpcVersion: 17 } as unknown as TransmissionTransport;
    const service = new SettingsService(transport, vi.fn());

    await service.setGroup('g', { honorsSessionLimits: false });

    expect(sendAction).toHaveBeenCalledWith({
      method: 'group-set',
      arguments: { name: 'g', honorsSessionLimits: false },
    });
  });
});
