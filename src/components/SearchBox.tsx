import type { ChangeEvent, KeyboardEvent, MouseEvent } from 'react';
import React, { useState, useRef, useCallback } from 'react';
import { observer } from 'mobx-react';
import useRootStore from '../hooks/useRootStore';
import { getMessage } from '../tools/i18n';

interface SearchBoxProps {
  /** Always open, with nothing to fold it away */
  pinned?: boolean;
}

const SearchBox = observer(({ pinned = false }: SearchBoxProps) => {
  const rootStore = useRootStore();
  const config = rootStore?.config;
  // A query survives a change of layout: never filter from a folded field
  const [unfolded, setExpanded] = useState(() => !!config?.searchQuery);
  const expanded = pinned || unfolded;
  const inputRef = useRef<HTMLInputElement>(null);

  const handleToggle = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      // Both branches used to run INSIDE the setExpanded updater. Updaters run
      // in the render phase and React may invoke them twice, so the MST action
      // mutated observable state during render and could fire the clear twice.
      if (expanded) {
        // Collapsing must clear the filter, exactly like Escape: a hidden
        // input kept filtering the list with no visible indicator, and
        // torrents just seemed to be missing
        config?.setSearchQuery('');
      } else {
        setTimeout(() => inputRef.current?.focus(), 0);
      }
      setExpanded(!expanded);
    },
    [config, expanded]
  );

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      config?.setSearchQuery(e.target.value);
    },
    [config]
  );

  const handleClear = useCallback(
    (e: MouseEvent<HTMLAnchorElement>) => {
      e.preventDefault();
      config?.setSearchQuery('');
      inputRef.current?.focus();
    },
    [config]
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLInputElement>) => {
      // With nothing to undo in a pinned field, Escape closes the popup as usual
      if (e.key === 'Escape' && !(pinned && !config?.searchQuery)) {
        e.preventDefault();
        e.stopPropagation();
        config?.setSearchQuery('');
        setExpanded(false);
      }
    },
    [config, pinned]
  );

  const query = config?.searchQuery || '';

  return (
    <li className={`search ${expanded ? 'expanded' : ''}${pinned ? ' pinned' : ''}`}>
      {expanded && (
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={getMessage('search')}
          aria-label={getMessage('search')}
        />
      )}
      {!pinned && (
        <a
          onClick={handleToggle}
          title={getMessage('search')}
          aria-label={getMessage('search')}
          className="btn search-icon"
          href="#search"
        />
      )}
      {expanded && query && (
        <a
          onClick={handleClear}
          className="btn clear-icon"
          aria-label={getMessage('clearSearch')}
          href="#clear"
        />
      )}
    </li>
  );
});

export default SearchBox;
