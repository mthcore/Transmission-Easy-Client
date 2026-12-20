import { describe, it, expect, vi, afterEach } from 'vitest';
import React from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import Dialog from '../Dialog';
import DialogSubject from '../DialogSubject';
import RootStoreCtx from '../../../tools/rootStoreCtx';

vi.mock('../../../tools/i18n', () => ({
  getMessage: (key: string, values?: string[]) => [key, ...(values ?? [])].join(' '),
}));

afterEach(cleanup);

describe('Dialog', () => {
  it('is named by its title', () => {
    render(<Dialog onClose={vi.fn()} title="Rename" />);

    expect(screen.getByRole('dialog', { name: 'Rename' })).toBeTruthy();
  });

  it('closes from its header', () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} title="Rename" />);

    fireEvent.click(screen.getByLabelText('DLG_BTN_CLOSE'));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('puts the focus in what it holds, not on its close button', () => {
    render(
      <Dialog onClose={vi.fn()} title="Rename">
        <input aria-label="name" />
      </Dialog>
    );

    expect(document.activeElement).toBe(screen.getByLabelText('name'));
  });

  it('closes on a click on the veil, which is the wrapper itself', async () => {
    const onClose = vi.fn();
    render(<Dialog onClose={onClose} title="Rename" />);
    const veil = screen.getByRole('dialog');

    // The listeners attach on a timeout, set before this one
    await new Promise((resolve) => setTimeout(resolve, 0));
    fireEvent.mouseDown(veil);
    fireEvent.click(veil);

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('DialogSubject', () => {
  const torrents = new Map([[7, { name: 'ubuntu\u202E.iso' }]]);

  function open(torrentIds: number[]) {
    return render(
      <RootStoreCtx.Provider value={{ client: { torrents } } as never}>
        <DialogSubject torrentIds={torrentIds} />
      </RootStoreCtx.Provider>
    );
  }

  it('names the torrent, without what would disguise its extension', () => {
    open([7]);

    expect(screen.getByText('ubuntu.iso')).toBeTruthy();
  });

  it('counts several torrents', () => {
    open([7, 8, 9]);

    expect(screen.getByText('selectedCount 3')).toBeTruthy();
  });

  it('keeps the name read when it opened', () => {
    const { rerender } = open([7]);
    torrents.set(7, { name: 'other.iso' });
    rerender(
      <RootStoreCtx.Provider value={{ client: { torrents } } as never}>
        <DialogSubject torrentIds={[7]} />
      </RootStoreCtx.Provider>
    );

    expect(screen.getByText('ubuntu.iso')).toBeTruthy();
  });
});
