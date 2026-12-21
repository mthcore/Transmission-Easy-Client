import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup } from '@testing-library/react';
import TorrentDetailsPeersTab from '../tabs/TorrentDetailsPeersTab';

afterEach(cleanup);

const peer = (overrides: Record<string, unknown> = {}) => ({
  address: '192.0.2.1',
  client: 'Transmission 4.1',
  progress: 0.64,
  downloadSpeed: 0,
  uploadSpeed: 0,
  flags: 'TUE',
  ...overrides,
});

const NO_SOURCE = {
  fromCache: 0,
  fromDht: 0,
  fromIncoming: 0,
  fromLpd: 0,
  fromLtep: 0,
  fromPex: 0,
  fromTracker: 0,
};

function draw(props: Record<string, unknown> = {}) {
  render(
    <TorrentDetailsPeersTab
      peers={[peer()] as never}
      loading={false}
      peersFrom={null}
      widths={{}}
      getResizeProps={() => ({ onMouseDown: vi.fn(), onClick: vi.fn() })}
      {...props}
    />
  );
}

const cells = () => Array.from(document.querySelectorAll('tbody td')).map((c) => c.textContent);

describe('TorrentDetailsPeersTab', () => {
  it('names its columns in the language of the page', () => {
    // The client column alone was written in English for every language
    draw();
    expect(screen.getByRole('columnheader', { name: 'PRS_COL_CLIENT' })).toBeInTheDocument();
  });

  it('shows a peer, with a dash for a direction where nothing moves', () => {
    draw();

    expect(cells()).toEqual(['192.0.2.1', 'Transmission 4.1', '64%', '-', '-', 'TUE']);
  });

  it('keeps two peers behind one address apart', () => {
    draw({ peers: [peer(), peer({ client: 'Deluge' })] });

    expect(document.querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('says it is loading only while there is nothing to show', () => {
    draw({ peers: [], loading: true });
    expect(screen.getByText('loading')).toBeInTheDocument();

    cleanup();
    draw({ loading: true });
    expect(screen.queryByText('loading')).not.toBeInTheDocument();
  });

  it('names only the sources that brought peers', () => {
    draw({ peersFrom: { ...NO_SOURCE, fromTracker: 12, fromPex: 3 } });

    expect(screen.getByText(/DT_PEERS_FROM:/).textContent).toBe(
      'DT_PEERS_FROM: DT_PEERS_FROM_TRACKER 12, DT_PEERS_FROM_PEX 3'
    );
  });

  it('says nothing of the sources when there is none', () => {
    draw({ peersFrom: NO_SOURCE });

    expect(screen.queryByText(/DT_PEERS_FROM/)).not.toBeInTheDocument();
  });
});
