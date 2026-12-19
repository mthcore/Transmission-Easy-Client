import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';

const store = vi.hoisted(() => ({ config: undefined as unknown }));
vi.mock('../../hooks/useRootStore', () => ({ default: () => store }));
vi.mock('../../tools/i18n', () => ({ getMessage: (key: string) => key }));

import SortMenu from '../SortMenu';

const setTorrentsSort = vi.fn();
const sortedBy = (by: string, direction: number) => {
  store.config = {
    torrentsSort: { by, direction },
    activeTorrentColumns: [{ column: 'peers', lang: 'OV_COL_PEERS' }],
    setTorrentsSort,
  };
};

afterEach(cleanup);
beforeEach(() => {
  setTorrentsSort.mockClear();
  sortedBy('added', -1);
});

const button = () => screen.getByRole('button', { name: /^sortBy/ });
const item = (name: string) => screen.getByRole('menuitemradio', { name });
const open = () => {
  render(<SortMenu />);
  fireEvent.click(button());
};

describe('SortMenu', () => {
  it('offers the date added, which the popup has no column for, and says it is in use', () => {
    open();

    expect(item('OV_COL_DATE_ADDED').getAttribute('aria-checked')).toBe('true');
    expect(item('sortDescending').getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(item('OV_COL_DATE_ADDED'));
  });

  it('changes the column and keeps the direction', () => {
    open();
    fireEvent.click(item('OV_COL_SIZE'));

    expect(setTorrentsSort).toHaveBeenCalledExactlyOnceWith('size', -1);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(button());
  });

  it('changes the direction and keeps the column', () => {
    open();
    fireEvent.click(item('sortAscending'));

    expect(setTorrentsSort).toHaveBeenCalledExactlyOnceWith('added', 1);
  });

  it('reads the 0 a column heading stores as descending', () => {
    sortedBy('name', 0);
    open();

    expect(item('sortDescending').getAttribute('aria-checked')).toBe('true');
  });

  it('names a column it does not offer', () => {
    sortedBy('peers', 1);
    render(<SortMenu labelled />);

    expect(button().textContent).toContain('OV_COL_PEERS');
  });

  it('moves with the arrows, around the ends', () => {
    open();
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(item('sortDescending'));
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(item('OV_COL_NAME'));
  });

  it('closes on Escape without closing the popup', () => {
    open();

    // false: the default action, which closes the popup, was prevented
    expect(fireEvent.keyDown(document.activeElement!, { key: 'Escape' })).toBe(false);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('closes on a click elsewhere', () => {
    open();
    fireEvent.pointerDown(document.body);

    expect(screen.queryByRole('menu')).toBeNull();
  });
});
