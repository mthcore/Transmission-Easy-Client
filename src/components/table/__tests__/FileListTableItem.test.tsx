import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { FileRow } from '../../../tools/fileTree';

vi.mock('../../menu/FileContextMenu', () => ({
  default: ({ children, path }: { children: React.ReactNode; path: string }) => (
    <tbody data-testid="menu" data-path={path}>
      {children}
    </tbody>
  ),
}));

const setLevel = vi.hoisted(() => vi.fn());
vi.mock('../../../hooks/useFileActions', () => ({ useFileActions: () => ({ setLevel }) }));

const store = vi.hoisted(() => ({
  config: undefined as unknown,
  fileList: undefined as unknown,
}));
vi.mock('../../../hooks/useRootStore', () => ({ default: () => store }));

import FileListTableItem from '../FileListTableItem';

/**
 * A row acts by NAME rather than by position, so that a list that reorders or
 * is filtered meanwhile cannot make it reach another file. The row of a folder
 * stands for everything the folder holds.
 */

afterEach(cleanup);

let picked: string[];
const list = () => store.fileList as Record<string, ReturnType<typeof vi.fn>>;

const figures = { sizeStr: '10 B', downloadedStr: '5 B', progress: 50, progressStr: '50.0%' };
const file = (name: string, extra = {}) => ({
  name,
  nameParts: name.split('/'),
  level: 2,
  ...figures,
  ...extra,
});
const fileRow = (name = 'Pack/ep01.mkv', extra = {}) =>
  ({ file: file(name, extra), depth: 1 }) as unknown as FileRow;
const folderRow = (extra = {}) =>
  ({
    folder: {
      path: 'Pack',
      name: 'Pack',
      files: [file('Pack/ep01.mkv'), file('Pack/ep02.mkv')],
      level: 2,
      ...figures,
      ...extra,
    },
    depth: 0,
    isOpen: true,
  }) as unknown as FileRow;

beforeEach(() => {
  setLevel.mockClear();
  picked = [];
  store.config = {
    visibleFileColumns: ['checkbox', 'name', 'size', 'downloaded', 'done', 'prio'].map(
      (column) => ({ column })
    ),
  };
  store.fileList = {
    isSelectedFile: (name: string) => picked.includes(name),
    selectFiles: vi.fn(),
    deselectFiles: vi.fn(),
    toggleFolder: vi.fn(),
    getIndexes: (names: string[]) => names.map((name) => Number(name.slice(-5, -4))),
    getFolderPath: () => 'Torrent/Pack',
  };
});

const draw = (row: FileRow) =>
  render(
    <table>
      <FileListTableItem row={row} />
    </table>
  );
const checkbox = () => screen.getByRole<HTMLInputElement>('checkbox');

describe('FileListTableItem — selecting', () => {
  it('takes the file by its name', () => {
    draw(fileRow());
    fireEvent.click(checkbox());
    expect(list().selectFiles).toHaveBeenCalledWith(['Pack/ep01.mkv'], false);
  });

  it('extends the selection when shift is held', () => {
    draw(fileRow());
    fireEvent.click(checkbox(), { shiftKey: true });
    expect(list().selectFiles).toHaveBeenCalledWith(['Pack/ep01.mkv'], true);
  });

  it('takes away a file that was selected, shift or not', () => {
    picked = ['Pack/ep01.mkv'];
    draw(fileRow());
    expect(screen.getByRole('row')).toHaveClass('selected');
    fireEvent.click(checkbox(), { shiftKey: true });
    expect(list().deselectFiles).toHaveBeenCalledWith(['Pack/ep01.mkv']);
    expect(list().selectFiles).not.toHaveBeenCalled();
  });

  it('takes everything a folder holds', () => {
    draw(folderRow());
    fireEvent.click(checkbox());
    expect(list().selectFiles).toHaveBeenCalledWith(['Pack/ep01.mkv', 'Pack/ep02.mkv'], false);
  });

  it('shows a folder as half selected, and completes it', () => {
    picked = ['Pack/ep02.mkv'];
    draw(folderRow());
    expect(checkbox().indeterminate).toBe(true);
    expect(screen.getByRole('row')).not.toHaveClass('selected');
    fireEvent.click(checkbox());
    expect(list().selectFiles).toHaveBeenCalled();
  });
});

describe('FileListTableItem — the name', () => {
  it('is only set back for a file that is in a folder', () => {
    draw(fileRow());
    expect(screen.getByRole('row')).toHaveClass('in-folder');
    cleanup();
    draw({ ...fileRow('film.mkv'), depth: 0 } as FileRow);
    expect(screen.getByRole('row')).not.toHaveClass('in-folder');
  });

  it('is that of the file alone: its folders have their own rows', () => {
    draw(fileRow());
    expect(screen.getByText('ep01.mkv')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('opens and closes a folder, and says which', () => {
    draw(folderRow());
    const button = screen.getByRole('button', { name: 'Pack' });
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(button);
    expect(list().toggleFolder).toHaveBeenCalledWith('Pack');
  });

  it('cannot hide its extension behind a right-to-left override', () => {
    // Left in, the extension the user reads is not the extension they get
    draw(fileRow('photo\u202egnp.exe'));
    expect(screen.getByRole('row').outerHTML).not.toContain('\u202e');
    cleanup();
    draw(folderRow({ name: 'Season\u202e1' }));
    expect(screen.getByRole('row').outerHTML).not.toContain('\u202e');
  });

  it('gives the menu the full path, that of the folder for a folder', () => {
    draw(folderRow());
    expect(screen.getByTestId('menu').dataset.path).toBe('Torrent/Pack');
    cleanup();
    draw(fileRow());
    expect(screen.getByTestId('menu').dataset.path).toBe('Pack/ep01.mkv');
  });
});

describe('FileListTableItem — the priority', () => {
  const select = () => screen.getByRole<HTMLSelectElement>('combobox');

  it('shows the one of the file and changes it', () => {
    draw(fileRow());
    expect(select().value).toBe('2');
    fireEvent.change(select(), { target: { value: '3' } });
    expect(setLevel).toHaveBeenCalledWith([1], 3);
  });

  it('changes a whole folder at once', () => {
    draw(folderRow());
    fireEvent.change(select(), { target: { value: '0' } });
    expect(setLevel).toHaveBeenCalledWith([1, 2], 0);
  });

  it('says so when the files of a folder do not agree', () => {
    draw(folderRow({ level: null }));
    expect(select().selectedOptions[0]).toHaveTextContent('mixedPriority');
  });

  it('does not show as complete, nor as plainly, what is not downloaded', () => {
    draw(fileRow(undefined, { level: 0, progress: 100, progressStr: '100%' }));
    expect(screen.getByRole('row')).toHaveClass('excluded');
    expect(document.querySelector('.complete')).toBeNull();
  });
});

describe('FileListTableItem — the columns', () => {
  it('skips a column with no renderer rather than failing the row', () => {
    store.config = { visibleFileColumns: [{ column: 'name' }, { column: 'somethingRemoved' }] };
    draw(fileRow());
    expect(screen.getAllByRole('cell')).toHaveLength(1);
  });

  it.each(['config', 'fileList'] as const)('renders nothing before the %s is there', (key) => {
    store[key] = undefined;
    draw(fileRow());
    expect(screen.queryByRole('row')).toBeNull();
  });
});
