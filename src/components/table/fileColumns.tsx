import type { ChangeEvent, MouseEvent } from 'react';
import React, { useEffect, useRef } from 'react';
import ProgressBar from '../ProgressBar';
import type { FileRow } from '../../tools/fileTree';
import { FILE_LEVELS } from '../../tools/filePriorities';
import { getMessage } from '../../tools/i18n';

export interface FileColumnCtx {
  row: FileRow;
  /** As displayed, see FileListTableItem */
  name: string;
  /** Null when only some of the files of a folder are */
  selected: boolean | null;
  onSelect: (e: MouseEvent<HTMLInputElement>) => void;
  onToggle: () => void;
  onSetLevel: (level: number) => void;
}

type ColumnRenderer = (ctx: FileColumnCtx) => React.ReactNode;

const fileColumnRenderers: Record<string, ColumnRenderer> = {
  checkbox: ({ name, selected, onSelect }) => (
    <td key="checkbox" className="checkbox">
      <RowCheckbox name={name} selected={selected} onSelect={onSelect} />
    </td>
  ),

  name: ({ row, name, onToggle }) => (
    <td key="name" className="name">
      <div style={{ paddingInlineStart: row.depth * 20 }} title={name}>
        {row.folder ? (
          <button type="button" className="folder" aria-expanded={row.isOpen} onClick={onToggle}>
            <bdi>{name}</bdi>
          </button>
        ) : (
          <bdi>{name}</bdi>
        )}
      </div>
    </td>
  ),

  size: ({ row }) => (
    <td key="size" className="size">
      <div>{(row.folder ?? row.file).sizeStr}</div>
    </td>
  ),

  downloaded: ({ row }) => (
    <td key="downloaded" className="downloaded">
      <div>{(row.folder ?? row.file).downloadedStr}</div>
    </td>
  ),

  done: ({ row }) => {
    const { progress, progressStr, level } = row.folder ?? row.file;
    const isComplete = progress === 100 && level !== 0;
    return (
      <td key="done" className="done">
        <ProgressBar
          progressStr={progressStr}
          progressClass={isComplete ? 'complete' : 'downloading'}
        />
      </td>
    );
  },

  prio: ({ row, name, onSetLevel }) => {
    const { level } = row.folder ?? row.file;
    return (
      <td key="prio" className="prio">
        <select
          value={level ?? ''}
          aria-label={`${getMessage('FI_COL_PRIO')}: ${name}`}
          onChange={(e: ChangeEvent<HTMLSelectElement>) => onSetLevel(Number(e.target.value))}
        >
          {level === null && (
            <option value="" disabled hidden>
              {getMessage('mixedPriority')}
            </option>
          )}
          {FILE_LEVELS.map(({ level: value, lang }) => (
            <option key={value} value={value}>
              {getMessage(lang)}
            </option>
          ))}
        </select>
      </td>
    );
  },
};

type RowCheckboxProps = Pick<FileColumnCtx, 'name' | 'selected' | 'onSelect'>;

const RowCheckbox = ({ name, selected, onSelect }: RowCheckboxProps) => {
  const ref = useRef<HTMLInputElement>(null);

  // Only exists as a property of the element
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = selected === null;
  }, [selected]);

  return (
    <input
      ref={ref}
      type="checkbox"
      checked={selected === true}
      // On the click, which is what says whether shift is held
      onClick={onSelect}
      onChange={noop}
      aria-label={name}
    />
  );
};

const noop = () => undefined;

export default fileColumnRenderers;
