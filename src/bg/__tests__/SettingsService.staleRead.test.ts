import { describe, it, expect, vi } from 'vitest';
import SettingsService, { type NormalizedSettings } from '../SettingsService';
import type TransmissionTransport from '../TransmissionTransport';

/**
 * Pins a defect that was fixed: it must not come back.
 */

type Query = { method: string; arguments?: Record<string, unknown> };

describe('SettingsService.updateSettings — a stale read lands after a fresh one', () => {
  it('does not let a full read started before a session-set overwrite its echo', async () => {
    // 1. updateSettings() sends session-get; the daemon answers pex=true.
    // 2. It now waits on session-stats.
    // 3. The user turns PEX off: session-set, then the echo session-get
    //    answers pex=false and is applied.
    // 4. session-stats answers; step 1's normalized pex=true is applied
    //    last, and the store shows PEX back on until the next refresh.
    let pex = true;
    let releaseStats!: () => void;
    const sendAction = vi.fn((query: Query) => {
      switch (query.method) {
        case 'session-get':
          return Promise.resolve({ result: 'success', arguments: { 'pex-enabled': pex } });
        case 'session-stats':
          return new Promise((resolve) => {
            releaseStats = () => resolve({ result: 'success', arguments: {} });
          });
        case 'session-set':
          pex = query.arguments!['pex-enabled'] as boolean;
          return Promise.resolve({ result: 'success', arguments: {} });
        default:
          return Promise.resolve({ result: 'success', arguments: {} });
      }
    });
    const transport = { sendAction, rpcVersion: 17 } as unknown as TransmissionTransport;
    const applySettings = vi.fn();
    const service = new SettingsService(transport, applySettings);

    const fullRead = service.updateSettings();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await service.applySetting('setPexEnabled', false);
    releaseStats();
    await fullRead;

    const last = applySettings.mock.calls[
      applySettings.mock.calls.length - 1
    ][0] as NormalizedSettings;
    expect(last.pexEnabled).toBe(false);
  });
});
