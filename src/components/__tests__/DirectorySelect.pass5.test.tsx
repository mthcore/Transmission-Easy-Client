import React from 'react';
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup } from '@testing-library/react';
import DirectorySelect, { readDirectoryChoice } from '../DirectorySelect';

afterEach(cleanup);

const folders = [{ name: 'Films', path: '/data/films/' }];

describe('DirectorySelect — pass 5', () => {
  it('pre-selects the custom entry when asked to', () => {
    render(<DirectorySelect folders={folders} showCustomOption defaultValue={-2} />);
    const select = document.querySelector('select') as HTMLSelectElement;
    expect(select.value).toBe('-2');
    expect(select.options[0].textContent).toBe('DT_CUSTOM');
  });

  it('names a folder without a name by its path', () => {
    render(<DirectorySelect folders={[{ name: '', path: '/x' }]} />);
    expect(document.querySelectorAll('option')[1].textContent).toBe('/x');
  });

  it('leaves out a known directory that is a configured folder with a trailing slash', () => {
    render(<DirectorySelect folders={folders} knownDirectories={['/data/films', '/data/tv']} />);
    const known = Array.from(document.querySelectorAll('optgroup option')).map(
      (o) => o.textContent
    );
    expect(known).toEqual(['/data/tv']);
  });

  it('reads a known path that holds a colon whole', () => {
    expect(readDirectoryChoice('path:C:/Downloads', folders)).toEqual({
      kind: 'path',
      path: 'C:/Downloads',
    });
  });

  it.each([[''], ['5'], ['abc']])('reads %j as a folder that is missing', (value) => {
    expect(readDirectoryChoice(value, folders)).toEqual({ kind: 'missing' });
  });
});
