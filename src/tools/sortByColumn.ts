type ColumnMap = Record<string, string>;
type SpecialHandler = (value: unknown) => unknown;
type SpecialHandlers = Record<string, SpecialHandler>;

interface Sortable {
  [key: string]: unknown;
}

// Built once: calling localeCompare with an options object constructs a fresh
// collator per comparison, which made sorting 5000 names ~40x slower — and the
// search box re-sorts on every keystroke.
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/**
 * The place of each text among the others, equal for the texts that sort alike.
 * Comparing two names is slow, and the lists are sorted again every second: the
 * names are compared once, then only their places are.
 */
function createRanking() {
  let ranks = new Map<string, number>();

  return (texts: string[]): Map<string, number> => {
    // Forgets the texts of torrents long gone, but not those a search leaves out
    const isStale = ranks.size > 1000 && ranks.size > texts.length * 4;
    if (isStale || texts.some((text) => !ranks.has(text))) {
      const known = isStale ? texts : [...ranks.keys(), ...texts];
      const sorted = Array.from(new Set(known)).sort(collator.compare);
      ranks = new Map();
      let rank = 0;
      sorted.forEach((text, i) => {
        if (i > 0 && collator.compare(sorted[i - 1], text) !== 0) rank++;
        ranks.set(text, rank);
      });
    }
    return ranks;
  };
}

/**
 * Creates a sorter function for sorting items by column
 */
export function createColumnSorter<T extends Sortable>(
  columnMap: ColumnMap = {},
  specialHandlers: SpecialHandlers = {}
) {
  let rankedColumn = '';
  let rank = createRanking();

  return function sortByColumn(items: T[], sortBy: string, direction: 1 | -1): T[] {
    const byColumn = columnMap[sortBy] || sortBy;
    // Apply the special handler if there is one for this column
    const handler = specialHandlers[byColumn];
    // Each value is read once, not at every comparison
    const entries = items.map((item) => ({
      item,
      value: handler ? handler(item[byColumn]) : item[byColumn],
    }));

    const texts = entries.map(({ value }) => value).filter((value) => typeof value === 'string');
    if (texts.length) {
      if (byColumn !== rankedColumn) {
        rankedColumn = byColumn;
        rank = createRanking();
      }
      const ranks = rank(texts);
      for (const entry of entries) {
        if (typeof entry.value === 'string') entry.value = ranks.get(entry.value);
      }
    }

    // Anything but 1 is descending: an older version stored a 0
    const up = direction === 1 ? 1 : -1;
    entries.sort(({ value: a }, { value: b }) => {
      if (a === b) return 0;
      // Missing values always land at the end, whichever direction is active
      // (returning a direction-dependent value floated them to the top when
      // sorting ascending)
      if (a == null) return b == null ? 0 : 1;
      if (b == null) return -1;
      return a > b ? up : -up;
    });

    return entries.map(({ item }) => item);
  };
}

// Special handler for ETA column (-1 = infinite, -2 = unknown): no estimate is a
// missing value, so it stays last in both directions
const etaHandler: SpecialHandler = (value) => ((value as number) < 0 ? null : value);

// Special handler for date columns (0/null/undefined means infinite)
const dateHandler: SpecialHandler = (value) => (!value ? Infinity : value);

// -2 is Transmission's infinite-ratio sentinel: it belongs at the TOP, not
// below every finite ratio
const sharedHandler: SpecialHandler = (value) => ((value as number) === -2 ? Infinity : value);

// Pre-configured sorter for torrents
export const torrentColumnMap: ColumnMap = {
  done: 'progress',
  downspd: 'downloadSpeed',
  upspd: 'uploadSpeed',
  upped: 'uploaded',
  added: 'addedTime',
  completed: 'completedTime',
  activity: 'activityDate',
  started: 'startDate',
  edited: 'editDate',
  status: 'statusCode',
  label: 'labelsStr',
  priority: 'bandwidthPriority',
  // The cell shows activeSeeds/activePeers; without this entry the comparator
  // read an undefined property and the column silently refused to sort
  seeds_peers: 'activeSeeds',
};

export const torrentSpecialHandlers: SpecialHandlers = {
  eta: etaHandler,
  addedTime: dateHandler,
  completedTime: dateHandler,
  activityDate: dateHandler,
  startDate: dateHandler,
  editDate: dateHandler,
  shared: sharedHandler,
};

// Pre-configured sorter for files
export const fileColumnMap: ColumnMap = {
  done: 'progress',
  prio: 'level',
};
