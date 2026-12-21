import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, cleanup, fireEvent, act } from '@testing-library/react';
import { types } from 'mobx-state-tree';
import CopyMagnetUrlDialogStore from '../../../stores/CopyMagnetUrlDialogStore';

const showError = vi.hoisted(() => vi.fn());
vi.mock('../../../tools/showError', () => ({ default: showError }));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => ({}) }));

import CopyMagnetUrlDialog from '../CopyMagnetUrlDialog';

/**
 * The dialog stays open until the clipboard write settles. A double click on
 * Copy (or Enter pressed twice) used to start two writes: the first closed the
 * dialog, which destroys its store, and the second then called close() on the
 * dead store and threw out of the promise callback.
 */

const Root = types
  .model('Root', { dialogs: types.map(CopyMagnetUrlDialogStore) })
  .actions((self) => ({
    destroyDialog(id: string) {
      self.dialogs.delete(id);
    },
  }));

afterEach(cleanup);

let resolvers: (() => void)[];

beforeEach(() => {
  resolvers = [];
  Object.defineProperty(navigator, 'clipboard', {
    value: {
      writeText: vi.fn(() => new Promise<void>((resolve) => resolvers.push(resolve))),
    },
    configurable: true,
    writable: true,
  });
});

describe('CopyMagnetUrlDialog — pressed twice before the copy lands', () => {
  it('closes once, without touching a store that is already gone', async () => {
    const root = Root.create({
      dialogs: {
        d1: {
          id: 'd1',
          type: 'copyMagnetUrl',
          magnetLink: 'magnet:?xt=urn:btih:ab',
          torrentIds: [1],
        },
      },
    });
    const dialogStore = root.dialogs.get('d1');
    render(<CopyMagnetUrlDialog dialogStore={dialogStore as never} />);
    const form = document.querySelector('form') as HTMLFormElement;
    fireEvent.submit(form);
    fireEvent.submit(form);
    // The second press waits for the first copy
    expect(resolvers).toHaveLength(1);

    const failures: unknown[] = [];
    const onRejection = (reason: unknown) => failures.push(reason);
    process.on('unhandledRejection', onRejection);
    try {
      await act(async () => {
        resolvers.forEach((resolve) => resolve());
        await new Promise((resolve) => setTimeout(resolve, 0));
      });
    } finally {
      process.off('unhandledRejection', onRejection);
    }

    expect(root.dialogs.size).toBe(0);
    expect(failures).toEqual([]);
  });
});
