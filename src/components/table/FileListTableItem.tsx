import { observer } from 'mobx-react';
import type { MouseEvent } from 'react';
import React from 'react';
import useRootStore from '../../hooks/useRootStore';
import { useFileActions } from '../../hooks/useFileActions';
import FileContextMenu from '../menu/FileContextMenu';
import stripBidiControls from '../../tools/stripBidiControls';
import type { FileRow } from '../../tools/fileTree';
import fileColumnRenderers from './fileColumns';

interface FileListTableItemProps {
  row: FileRow;
}

/** One file, or a folder: ticking that one or giving it a priority is for all it holds */
const FileListTableItem = observer(({ row }: FileListTableItemProps) => {
  const { config, fileList } = useRootStore();
  const { setLevel } = useFileActions();

  if (!config || !fileList) return null;

  const { folder, file } = row;
  const ids = folder ? folder.files.map(({ name }) => name) : [file.name];
  const selectedCount = ids.filter((id) => fileList.isSelectedFile(id)).length;
  const selected = selectedCount === ids.length || (selectedCount > 0 ? null : false);

  // Names are attacker-controlled: without this a U+202E can spoof the
  // extension that is read
  const name = stripBidiControls(folder ? folder.name : file.nameParts[file.nameParts.length - 1]);

  const handleSelect = (e: MouseEvent<HTMLInputElement>) => {
    if (selected) {
      fileList.deselectFiles(ids);
    } else {
      fileList.selectFiles(ids, e.shiftKey);
    }
  };

  const ctx = {
    row,
    name,
    selected,
    onSelect: handleSelect,
    onToggle: () => {
      if (folder) fileList.toggleFolder(folder.path);
    },
    onSetLevel: (level: number) => setLevel(fileList.getIndexes(ids), level),
  };

  const classList = [folder ? 'folder-row' : 'file-row'];
  if (file && row.depth > 0) classList.push('in-folder');
  if (selected) classList.push('selected');
  if ((folder ?? file).level === 0) classList.push('excluded');

  return (
    <FileContextMenu ids={ids} path={folder ? fileList.getFolderPath(folder) : file.name}>
      <tr className={classList.join(' ')}>
        {config.visibleFileColumns.map(({ column }) => fileColumnRenderers[column]?.(ctx))}
      </tr>
    </FileContextMenu>
  );
});

export default FileListTableItem;
