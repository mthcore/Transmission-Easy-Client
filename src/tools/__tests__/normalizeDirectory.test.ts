import { describe, it, expect } from 'vitest';
import normalizeDirectory from '../normalizeDirectory';

describe('normalizeDirectory', () => {
  it('drops trailing separators so one folder is one destination', () => {
    expect(normalizeDirectory('/data/films/')).toBe('/data/films');
    expect(normalizeDirectory('/data/films//')).toBe('/data/films');
    expect(normalizeDirectory('D:\\Torrents\\')).toBe('D:\\Torrents');
  });

  it('keeps a root that is nothing but a separator', () => {
    expect(normalizeDirectory('/')).toBe('/');
  });

  it('leaves case and inner separators alone', () => {
    expect(normalizeDirectory('/Data/Films')).toBe('/Data/Films');
  });
});
