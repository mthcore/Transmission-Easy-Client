import type { ReactNode } from 'react';
import React from 'react';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { observer } from 'mobx-react';
import useRootStore from '../../hooks/useRootStore';
import { useFileActions } from '../../hooks/useFileActions';
import { FILE_PRIORITIES } from '../../tools/filePriorities';
import { getMessage } from '../../tools/i18n';

interface FileContextMenuProps {
  children: ReactNode;
  /** The files the row stands for */
  ids: string[];
  /** The row itself, file or folder, as the daemon names it */
  path: string;
}

const FileContextMenu = observer(({ children, ids, path }: FileContextMenuProps) => {
  const { fileList } = useRootStore();

  // The menu acts on the selection, so it always has to hold what was pointed at
  const handleOpenChange = (open: boolean) => {
    if (!open || !fileList || ids.every((id) => fileList.isSelectedFile(id))) return;
    fileList.resetSelectedIds();
    fileList.selectFiles(ids);
  };

  return (
    <ContextMenu.Root onOpenChange={handleOpenChange}>
      <ContextMenu.Trigger asChild>{children}</ContextMenu.Trigger>
      <ContextMenu.Portal>
        <FileMenuContent path={path} />
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
});

const FileMenuContent = observer(({ path }: { path: string }) => {
  const rootStore = useRootStore();
  const { fileList, client } = rootStore;
  const { setPriority, setWanted } = useFileActions();

  if (!fileList?.selectedIds.length || !client) return null;

  // A tick is only shown when the whole selection agrees; a mixed selection
  // has no single current value to display.
  const files = fileList.selectedFiles;
  const agreedPriority =
    files.length && files.every((file) => file.priority === files[0].priority)
      ? files[0].priority
      : null;
  const allWanted = files.length > 0 && files.every((file) => file.wanted);
  const noneWanted = files.length > 0 && files.every((file) => !file.wanted);

  const selection = fileList.selectedIndexes;
  // All that the search leaves in the list, without selecting it first
  const shown = fileList.visibleIndexes;

  const handleRename = () => {
    rootStore.createDialog({ type: 'rename', path, torrentIds: [fileList.id] });
  };

  return (
    <ContextMenu.Content className="context-menu">
      <ContextMenu.Item className="context-menu-item" onSelect={() => setWanted(selection, true)}>
        {(allWanted ? '✓ ' : '') + getMessage('downloadFile')}
      </ContextMenu.Item>
      <ContextMenu.Item className="context-menu-item" onSelect={() => setWanted(selection, false)}>
        {(noneWanted ? '✓ ' : '') + getMessage('MF_DONT')}
      </ContextMenu.Item>

      <ContextMenu.Separator className="context-menu-separator" />

      {FILE_PRIORITIES.map(({ level, lang }) => (
        <PriorityItem
          key={level}
          lang={lang}
          selected={agreedPriority === level}
          onSelect={() => setPriority(selection, level)}
        />
      ))}

      <ContextMenu.Separator className="context-menu-separator" />

      <ContextMenu.Sub>
        <ContextMenu.SubTrigger className="context-menu-item context-menu-subtrigger">
          {`${getMessage('applyToShownFiles')} (${shown.length})`}
          <span className="context-menu-arrow">›</span>
        </ContextMenu.SubTrigger>
        <ContextMenu.Portal>
          <ContextMenu.SubContent className="context-menu">
            <ContextMenu.Item className="context-menu-item" onSelect={() => setWanted(shown, true)}>
              {getMessage('downloadFile')}
            </ContextMenu.Item>
            <ContextMenu.Item
              className="context-menu-item"
              onSelect={() => setWanted(shown, false)}
            >
              {getMessage('MF_DONT')}
            </ContextMenu.Item>
            <ContextMenu.Separator className="context-menu-separator" />
            {FILE_PRIORITIES.map(({ level, lang }) => (
              <PriorityItem
                key={level}
                lang={lang}
                selected={false}
                onSelect={() => setPriority(shown, level)}
              />
            ))}
          </ContextMenu.SubContent>
        </ContextMenu.Portal>
      </ContextMenu.Sub>

      <ContextMenu.Separator className="context-menu-separator" />

      <ContextMenu.Item className="context-menu-item" onSelect={handleRename}>
        {getMessage('rename')}
      </ContextMenu.Item>
    </ContextMenu.Content>
  );
});

interface PriorityItemProps {
  lang: string;
  selected: boolean;
  onSelect: () => void;
}

const PriorityItem = ({ lang, selected, onSelect }: PriorityItemProps) => (
  <ContextMenu.Item className="context-menu-item" onSelect={onSelect}>
    {selected && <span className="context-menu-check">●</span>}
    {getMessage(lang)}
  </ContextMenu.Item>
);

export default FileContextMenu;
