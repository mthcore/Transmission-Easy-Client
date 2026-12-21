import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';

const store = vi.hoisted(() => ({ client: undefined as unknown }));
vi.mock('../useRootStore', () => ({ default: () => store }));

import useCapturedTorrentIds from '../useCapturedTorrentIds';

afterEach(cleanup);

const torrents = (entries: [number, string][]) => ({
  torrents: new Map(entries.map(([id, hashString]) => [id, { hashString }])),
});

let seen: unknown[] = [];
const Probe = ({ ids }: { ids: number[] }) => {
  seen = useCapturedTorrentIds(ids);
  return null;
};

describe('useCapturedTorrentIds', () => {
  it('turns each id into the hash of the torrent it names at open', () => {
    store.client = torrents([
      [1, 'aaa'],
      [2, 'bbb'],
    ]);
    render(<Probe ids={[2, 1]} />);
    expect(seen).toEqual(['bbb', 'aaa']);
  });

  it('passes an id with no known torrent through unchanged', () => {
    store.client = torrents([[1, 'aaa']]);
    render(<Probe ids={[1, 9]} />);
    expect(seen).toEqual(['aaa', 9]);
  });

  it('keeps the hashes of the open, whatever later holds the ids', () => {
    store.client = torrents([[1, 'aaa']]);
    const view = render(<Probe ids={[1]} />);
    store.client = torrents([[1, 'zzz']]);
    view.rerender(<Probe ids={[1]} />);
    expect(seen).toEqual(['aaa']);
  });

  it('copes with no client at all', () => {
    store.client = undefined;
    render(<Probe ids={[3]} />);
    expect(seen).toEqual([3]);
  });
});
