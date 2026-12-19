import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../TransmissionClient');
import bgSingleton from '../Bg';
import type { DiskSpaceNotifier } from '../DiskSpaceService';

const bg = bgSingleton as unknown as DiskSpaceNotifier;
const create = vi.mocked(chrome.notifications.create);

const last = () => create.mock.calls[0] as unknown as [string, Record<string, string>];

beforeEach(() => {
  create.mockClear();
});

describe('diskSpaceNotify', () => {
  it('says how much is left and in which folder', () => {
    bg.diskSpaceNotify({ level: 'low', path: '/data', available: 18.4e9, percent: 3.21 });

    const [id, options] = last();
    expect(id).toBe('disk-low');
    expect(options.title).toBe('diskSpaceLow');
    expect(options.message).toBe('freeSpace: 18.4 GB (3.2%)\n/data');
  });

  it('has its own title once the disk is nearly full', () => {
    bg.diskSpaceNotify({ level: 'critical', path: '/data', available: 0, percent: 0 });

    const [id, options] = last();
    expect(id).toBe('disk-critical');
    expect(options.title).toBe('diskSpaceCritical');
  });
});
