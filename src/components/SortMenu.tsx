import type { KeyboardEvent, FocusEvent } from 'react';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react';
import useRootStore from '../hooks/useRootStore';
import { getMessage } from '../tools/i18n';

/** Columns worth sorting by, with their name. They need not be on screen. */
const SORT_BY: readonly (readonly [string, string])[] = [
  ['added', 'OV_COL_DATE_ADDED'],
  ['name', 'OV_COL_NAME'],
  ['done', 'sortProgress'],
  ['status', 'OV_COL_STATUS'],
  ['size', 'OV_COL_SIZE'],
  ['downspd', 'OV_COL_DOWNSPD'],
  ['upspd', 'OV_COL_UPSPD'],
  ['eta', 'OV_COL_ETA'],
  ['shared', 'OV_COL_SHARED'],
];

const ASCENDING = 1;
const DESCENDING = -1;

interface SortMenuProps {
  /** Spells the current sort out instead of showing an icon alone */
  labelled?: boolean;
}

const SortMenu = observer(({ labelled = false }: SortMenuProps) => {
  const config = useRootStore().config;
  const [open, setOpen] = useState(false);
  const refRoot = useRef<HTMLDivElement>(null);
  const refButton = useRef<HTMLButtonElement>(null);
  const refMenu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const items = refMenu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]');
    (refMenu.current?.querySelector<HTMLElement>('[aria-checked="true"]') ?? items?.[0])?.focus();

    const handlePointerDown = (e: PointerEvent) => {
      if (!refRoot.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    refButton.current?.focus();
  }, []);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === 'Escape') {
        // Left alone, the key would close the whole popup
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      const items = Array.from(
        refMenu.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]') ?? []
      );
      const at = items.indexOf(document.activeElement as HTMLElement);
      const target = {
        ArrowDown: (at + 1) % items.length,
        ArrowUp: (at - 1 + items.length) % items.length,
        Home: 0,
        End: items.length - 1,
      }[e.key];
      if (target === undefined) return;
      e.preventDefault();
      items[target]?.focus();
    },
    [close]
  );

  const handleBlur = useCallback((e: FocusEvent<HTMLDivElement>) => {
    if (e.relatedTarget && !refRoot.current?.contains(e.relatedTarget as Node)) setOpen(false);
  }, []);

  if (!config) return null;

  const { by } = config.torrentsSort;
  // A click on a column heading stores 0 for descending
  const direction = config.torrentsSort.direction === ASCENDING ? ASCENDING : DESCENDING;
  // The table can also sort by a column this menu does not offer
  const nameKey =
    SORT_BY.find(([column]) => column === by)?.[1] ??
    config.activeTorrentColumns.find((column) => column.column === by)?.lang;
  const name = nameKey ? getMessage(nameKey) : by;
  const wayName = getMessage(direction === ASCENDING ? 'sortAscending' : 'sortDescending');
  const title = `${getMessage('sortBy')}: ${name} (${wayName})`;

  const pick = (column: string, way: number) => {
    config.setTorrentsSort(column, way);
    close();
  };

  const item = (key: string, text: string, checked: boolean, onClick: () => void) => (
    <button
      key={key}
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      tabIndex={-1}
      onClick={onClick}
    >
      {text}
    </button>
  );

  return (
    <div className="sort-menu" ref={refRoot} onBlur={handleBlur}>
      <button
        ref={refButton}
        type="button"
        className={labelled ? 'sort-label' : 'btn sort'}
        title={title}
        aria-label={title}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {labelled && (
          <>
            <span className="sort-by">{getMessage('sortBy')}</span>
            {name}
            <span className={`way ${direction === ASCENDING ? 'up' : 'down'}`} />
          </>
        )}
      </button>
      {open && (
        <div
          ref={refMenu}
          className="sort-list"
          role="menu"
          aria-label={getMessage('sortBy')}
          onKeyDown={handleKeyDown}
        >
          <div role="group">
            {SORT_BY.map(([column, key]) =>
              item(column, getMessage(key), column === by, () => pick(column, direction))
            )}
          </div>
          <div role="group">
            {item('up', getMessage('sortAscending'), direction === ASCENDING, () =>
              pick(by, ASCENDING)
            )}
            {item('down', getMessage('sortDescending'), direction === DESCENDING, () =>
              pick(by, DESCENDING)
            )}
          </div>
        </div>
      )}
    </div>
  );
});

export default SortMenu;
