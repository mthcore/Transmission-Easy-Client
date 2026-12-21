import type { ChangeEvent } from 'react';
import React from 'react';
import { CUSTOM_PATH_INDEX, DEFAULT_PATH_INDEX } from '../constants';
import normalizeDirectory from '../tools/normalizeDirectory';
import type { Folder } from '../types/bg';
import { getMessage } from '../tools/i18n';

interface DirectorySelectProps {
  folders: Folder[];
  /** Destinations torrents already use (ClientStore.knownDirectories) */
  knownDirectories?: string[];
  name?: string;
  defaultValue?: number;
  showCustomOption?: boolean;
  onChange?: (e: ChangeEvent<HTMLSelectElement>) => void;
  label?: string;
}

/**
 * A folder carries its path behind this prefix, which no index can start
 * with. Not its place in the list: the list follows the storage, and a folder
 * taken out under an open dialog moved the next one to the place picked.
 */
const KNOWN_PREFIX = 'path:';

export type DirectoryChoice =
  | { kind: 'default' }
  | { kind: 'custom' }
  | { kind: 'path'; path: string }
  /** A configured folder that is gone: the list changed under the dialog */
  | { kind: 'missing' };

/** What the user picked in a DirectorySelect, given the folders it listed */
export function readDirectoryChoice(value: string, folders: Folder[]): DirectoryChoice {
  if (value.startsWith(KNOWN_PREFIX)) {
    return { kind: 'path', path: value.slice(KNOWN_PREFIX.length) };
  }
  const index = parseInt(value, 10);
  if (index === CUSTOM_PATH_INDEX) return { kind: 'custom' };
  if (index === DEFAULT_PATH_INDEX) return { kind: 'default' };
  // An empty value (no option selected) is not a choice of the default: the
  // Move dialog would then move torrents somewhere the user never picked
  const folder = Number.isNaN(index) ? undefined : folders[index];
  return folder ? { kind: 'path', path: folder.path } : { kind: 'missing' };
}

const DirectorySelect = ({
  folders,
  knownDirectories = [],
  name = 'directory',
  defaultValue = DEFAULT_PATH_INDEX,
  showCustomOption = false,
  onChange,
  label,
}: DirectorySelectProps) => {
  // A configured folder already offers its path, under the name the user gave it
  const configured = new Set(folders.map((folder) => normalizeDirectory(folder.path)));
  const known = knownDirectories.filter((directory) => !configured.has(directory));

  if (!folders.length && !known.length) {
    return null;
  }

  return (
    <label className="dialog-field">
      <span>{label || getMessage('folder')}</span>
      <select name={name} defaultValue={defaultValue} onChange={onChange}>
        {/* This option was rendered with no text at all, and it is the
            pre-selected one in the Move dialog: the user saw a blank line
            with nothing saying it means "type a path below". */}
        {showCustomOption && <option value={CUSTOM_PATH_INDEX}>{getMessage('DT_CUSTOM')}</option>}
        <option value={DEFAULT_PATH_INDEX}>{getMessage('defaultPath')}</option>
        {folders.map((folder, index) => (
          <option key={`option-${index}`} value={KNOWN_PREFIX + folder.path}>
            {folder.name || folder.path}
          </option>
        ))}
        {known.length > 0 && (
          <optgroup label={getMessage('knownDirectories')}>
            {known.map((directory) => (
              <option key={directory} value={KNOWN_PREFIX + directory}>
                {directory}
              </option>
            ))}
          </optgroup>
        )}
      </select>
    </label>
  );
};

export default DirectorySelect;
