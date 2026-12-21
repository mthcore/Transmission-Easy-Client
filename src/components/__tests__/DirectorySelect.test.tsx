import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import DirectorySelect, { readDirectoryChoice } from '../DirectorySelect';

afterEach(cleanup);

const folders = [
  { name: 'Films', path: '/data/films' },
  { name: '', path: '/data/series/' },
];

const options = () =>
  Array.from(document.querySelectorAll('option')).map((option) => ({
    value: option.value,
    text: option.textContent,
    group: option.parentElement?.tagName === 'OPTGROUP',
  }));

describe('DirectorySelect — what it offers', () => {
  it('offers the destinations torrents use after the configured folders', () => {
    render(<DirectorySelect folders={folders} knownDirectories={['/data/music']} />);

    expect(options()).toEqual([
      { value: '-1', text: 'defaultPath', group: false },
      { value: 'path:/data/films', text: 'Films', group: false },
      { value: 'path:/data/series/', text: '/data/series/', group: false },
      { value: 'path:/data/music', text: '/data/music', group: true },
    ]);
  });

  it('does not repeat a configured folder among the known ones', () => {
    render(
      <DirectorySelect folders={folders} knownDirectories={['/data/films', '/data/series']} />
    );

    expect(document.querySelector('optgroup')).toBeNull();
  });

  it('shows up for known destinations even with no configured folder', () => {
    render(<DirectorySelect folders={[]} knownDirectories={['/data/music']} />);

    expect(document.querySelector('select')).not.toBeNull();
  });

  it('stays out of the way when there is nothing to choose from', () => {
    render(<DirectorySelect folders={[]} knownDirectories={[]} />);

    expect(document.querySelector('select')).toBeNull();
  });
});

describe('readDirectoryChoice', () => {
  it('reads the default, the custom entry and a configured folder', () => {
    expect(readDirectoryChoice('-1', folders)).toEqual({ kind: 'default' });
    expect(readDirectoryChoice('-2', folders)).toEqual({ kind: 'custom' });
    expect(readDirectoryChoice('0', folders)).toEqual({ kind: 'path', path: '/data/films' });
  });

  it('reads a known destination by its path', () => {
    expect(readDirectoryChoice('path:/data/music', folders)).toEqual({
      kind: 'path',
      path: '/data/music',
    });
  });

  it('reports a folder gone from under the dialog, or no selection, as missing', () => {
    expect(readDirectoryChoice('7', folders)).toEqual({ kind: 'missing' });
    expect(readDirectoryChoice('', folders)).toEqual({ kind: 'missing' });
  });
});
