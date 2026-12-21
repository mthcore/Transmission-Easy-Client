import { describe, it, expect } from 'vitest';
import { types } from 'mobx-state-tree';
import ListSelectStore from '../ListSelectStore';

/**
 * A second shift-click must reshape the range from the row the user clicked
 * first, whichever way the first range went. The anchor is read as "the id
 * selected last", and a range is stored in display order, so after a range
 * going DOWN the anchor silently moves to its bottom row, while after a range
 * going UP it stays where the user clicked.
 */

const TestStore = ListSelectStore.props({
  order: types.optional(types.array(types.number), []),
}).views((self) => ({
  get _sortedIds(): number[] {
    return self.order.slice();
  },
}));

const create = () => TestStore.create({ order: [10, 20, 30, 40, 50] });

describe('ListSelectStore — the anchor of a shift range', () => {
  it('stays on the clicked row after a range going up (works today)', () => {
    const store = create();
    store.addSelectedId(30);
    store.addMultipleSelectedId(10);
    store.addMultipleSelectedId(50);

    expect(store.selectedIds.slice()).toEqual([30, 40, 50]);
  });

  it('stays on the clicked row after a range going down', () => {
    const store = create();
    store.addSelectedId(30);
    store.addMultipleSelectedId(50);
    store.addMultipleSelectedId(10);

    // Today: [10, 20, 30, 40, 50] — the anchor moved to 50
    expect(store.selectedIds.slice()).toEqual([10, 20, 30]);
  });
});
