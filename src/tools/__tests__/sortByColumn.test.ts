import { describe, it, expect } from 'vitest';
import {
  createColumnSorter,
  torrentColumnMap,
  torrentSpecialHandlers,
  fileColumnMap,
} from '../sortByColumn';

describe('createColumnSorter', () => {
  const items = [
    { name: 'Charlie', size: 300, eta: 100 },
    { name: 'Alpha', size: 100, eta: -1 },
    { name: 'Bravo', size: 200, eta: 50 },
  ];

  const sorter = createColumnSorter();

  // direction: 1 = ascending (smallest first), -1 = descending (biggest first)

  it('sorts ascending by string column', () => {
    const result = sorter(items, 'name', 1);
    expect(result.map((i) => i.name)).toEqual(['Alpha', 'Bravo', 'Charlie']);
  });

  it('sorts descending by string column', () => {
    const result = sorter(items, 'name', -1);
    expect(result.map((i) => i.name)).toEqual(['Charlie', 'Bravo', 'Alpha']);
  });

  it('sorts ascending by numeric column', () => {
    const result = sorter(items, 'size', 1);
    expect(result.map((i) => i.size)).toEqual([100, 200, 300]);
  });

  it('sorts descending by numeric column', () => {
    const result = sorter(items, 'size', -1);
    expect(result.map((i) => i.size)).toEqual([300, 200, 100]);
  });

  it('does not mutate the original array', () => {
    const original = [...items];
    sorter(items, 'name', 1);
    expect(items).toEqual(original);
  });

  it('handles null values by pushing them to the end (descending)', () => {
    const withNulls = [
      { name: 'B', value: 2 },
      { name: 'A', value: null },
      { name: 'C', value: 1 },
    ];
    const result = sorter(withNulls, 'value', -1);
    expect(result.map((i) => i.name)).toEqual(['B', 'C', 'A']);
  });

  it('handles undefined values by pushing them to the end (descending)', () => {
    const withUndefined = [{ name: 'B', value: 2 }, { name: 'A' }, { name: 'C', value: 1 }];
    const result = sorter(withUndefined, 'value', -1);
    expect(result.map((i) => i.name)).toEqual(['B', 'C', 'A']);
  });

  it('pushes missing values to the end when sorting ascending too', () => {
    const withNulls = [
      { name: 'B', value: 2 },
      { name: 'A', value: null },
      { name: 'C', value: 1 },
    ];
    const result = sorter(withNulls, 'value', 1);
    expect(result.map((i) => i.name)).toEqual(['C', 'B', 'A']);
  });

  it('sorts names case-insensitively instead of by code point', () => {
    const names = [{ name: 'Zoo' }, { name: 'apple' }, { name: 'Banana' }];
    const result = sorter(names, 'name', 1);
    expect(result.map((i) => i.name)).toEqual(['apple', 'Banana', 'Zoo']);
  });

  it('handles equal values', () => {
    const items = [
      { name: 'A', value: 1 },
      { name: 'B', value: 1 },
    ];
    const result = sorter(items, 'value', 1);
    expect(result.length).toBe(2);
    // Both have value 1, order preserved (stable sort) or at least both present
    expect(result.map((i) => i.value)).toEqual([1, 1]);
  });
});

describe('createColumnSorter with column mapping', () => {
  const sorter = createColumnSorter(torrentColumnMap, torrentSpecialHandlers);

  it('maps column names (done -> progress)', () => {
    const items = [
      { name: 'A', progress: 0.5 },
      { name: 'B', progress: 0.9 },
      { name: 'C', progress: 0.1 },
    ];
    const result = sorter(items, 'done', 1);
    expect(result.map((i) => i.name)).toEqual(['C', 'A', 'B']);
  });

  it('actually sorts the seeds/peers column', () => {
    const items = [
      { name: 'A', activeSeeds: 9 },
      { name: 'B', activeSeeds: 1 },
      { name: 'C', activeSeeds: 5 },
    ];
    // Used to be a silent no-op: no mapping meant every row compared undefined
    expect(sorter(items, 'seeds_peers', 1).map((i) => i.name)).toEqual(['B', 'C', 'A']);
    expect(sorter(items, 'seeds_peers', -1).map((i) => i.name)).toEqual(['A', 'C', 'B']);
  });

  it('sorts the infinite-ratio sentinel (-2) above every finite ratio', () => {
    const items = [
      { name: 'A', shared: 1500 },
      { name: 'B', shared: -2 }, // seeded without downloading = infinite
      { name: 'C', shared: 300 },
    ];
    expect(sorter(items, 'shared', -1).map((i) => i.name)).toEqual(['B', 'A', 'C']);
  });

  it('applies eta special handler (-1 treated as Infinity)', () => {
    const items = [
      { name: 'A', eta: -1 },
      { name: 'B', eta: 100 },
      { name: 'C', eta: 50 },
    ];
    const result = sorter(items, 'eta', 1);
    expect(result.map((i) => i.name)).toEqual(['C', 'B', 'A']);
  });

  it('sorts eta -2 (unknown) with -1 (infinite) at the end, not before real ETAs', () => {
    const items = [
      { name: 'A', eta: -2 },
      { name: 'B', eta: 100 },
      { name: 'C', eta: -1 },
      { name: 'D', eta: 10 },
    ];
    const result = sorter(items, 'eta', 1);
    expect(result.map((i) => i.name).slice(0, 2)).toEqual(['D', 'B']);
    expect(
      result
        .map((i) => i.name)
        .slice(2)
        .sort()
    ).toEqual(['A', 'C']);
  });

  it('keeps torrents without an estimate last in both directions', () => {
    const items = [
      { name: 'A', eta: -1 },
      { name: 'B', eta: 100 },
      { name: 'C', eta: 50 },
    ];
    expect(sorter(items, 'eta', -1).map((i) => i.name)).toEqual(['B', 'C', 'A']);
  });

  it('applies date handler (0 treated as Infinity)', () => {
    const items = [
      { name: 'A', addedTime: 0 },
      { name: 'B', addedTime: 1000 },
      { name: 'C', addedTime: 500 },
    ];
    const result = sorter(items, 'added', 1);
    expect(result.map((i) => i.name)).toEqual(['C', 'B', 'A']);
  });
});

describe('file column mapping', () => {
  const sorter = createColumnSorter(fileColumnMap);

  it('maps done -> progress for files', () => {
    const items = [
      { name: 'a.txt', progress: 1.0 },
      { name: 'b.txt', progress: 0.5 },
    ];
    const result = sorter(items, 'done', 1);
    expect(result.map((i) => i.name)).toEqual(['b.txt', 'a.txt']);
  });
});

describe('the order of the names, which is remembered', () => {
  const names = (list: string[]) => list.map((name, i) => ({ name, i }));

  it('places a name that was not there the time before', () => {
    const sorter = createColumnSorter();
    sorter(names(['b', 'd']), 'name', 1);
    const sorted = sorter(names(['d', 'c10', 'b', 'c9', 'A']), 'name', 1);
    expect(sorted.map(({ name }) => name)).toEqual(['A', 'b', 'c9', 'c10', 'd']);
  });

  it('leaves names that differ by case or accents only as they came', () => {
    const sorter = createColumnSorter();
    const list = names(['é', 'b', 'E', 'e']);
    expect(sorter(list, 'name', 1).map(({ name }) => name)).toEqual(['b', 'é', 'E', 'e']);
    expect(sorter(list, 'name', -1).map(({ name }) => name)).toEqual(['é', 'E', 'e', 'b']);
  });

  it('does not mix the texts of two columns', () => {
    const sorter = createColumnSorter();
    const list = [
      { name: 'a', path: 'z' },
      { name: 'b', path: 'y' },
    ];
    expect(sorter(list, 'name', 1)[0].name).toBe('a');
    expect(sorter(list, 'path', 1)[0].name).toBe('b');
    expect(sorter(list, 'name', 1)[0].name).toBe('a');
  });

  it('still sorts once it has forgotten the names long gone', () => {
    const sorter = createColumnSorter();
    sorter(names(Array.from({ length: 1500 }, (_, i) => `old ${i}`)), 'name', 1);
    expect(sorter(names(['b', 'a']), 'name', 1).map(({ name }) => name)).toEqual(['a', 'b']);
  });
});
