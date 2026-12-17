import React, { useCallback, useState, FormEvent, ChangeEvent, useMemo } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DirectorySelect, { readDirectoryChoice } from '../DirectorySelect';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import { useDialogClose } from '../../hooks/useDialogClose';
import useCapturedTorrentIds from '../../hooks/useCapturedTorrentIds';
import type { Folder } from '../../types/bg';

interface MoveDialogStore {
  close: () => void;
  directory: string;
  torrentIds: number[];
}

interface MoveDialogProps {
  dialogStore: MoveDialogStore;
}

const MoveDialog = observer(({ dialogStore }: MoveDialogProps) => {
  const rootStore = useRootStore();
  const [showCustomLocation, setShowCustomLocation] = useState(true);
  const handleClose = useDialogClose(dialogStore);
  const client = rootStore?.client;
  const config = rootStore?.config;
  const targetIds = useCapturedTorrentIds(dialogStore.torrentIds);
  // Memoised: a fresh [] per render would rebuild the handlers below each time
  const folders = useMemo(() => (config?.folders as Folder[] | undefined) ?? [], [config?.folders]);

  const handleSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;

      let location: string | null = null;

      const directorySelect = form.elements.namedItem('directory') as HTMLSelectElement | null;
      if (directorySelect) {
        const choice = readDirectoryChoice(directorySelect.value, folders);
        if (choice.kind === 'default') location = client?.settings?.downloadDir ?? null;
        else if (choice.kind === 'path') location = choice.path;
        // custom, or a folder gone from under the dialog: the typed path
      }

      if (location === null) {
        // The custom-location input only exists when that option is selected;
        // a folder that vanished (or settings not synced yet) used to make
        // this throw and abandon the move with no feedback
        const locationInput = form.elements.namedItem('location') as HTMLInputElement | null;
        location = locationInput ? locationInput.value.trim() : '';
      }

      if (!location) {
        showError(
          chrome.i18n.getMessage('OV_FL_ERROR') || 'Failed to move torrent',
          new Error('No destination selected')
        );
        return;
      }

      client?.torrentSetLocation(targetIds, location).catch((err) => {
        showError(chrome.i18n.getMessage('OV_FL_ERROR') || 'Failed to move torrent', err);
      });

      dialogStore.close();
    },
    [client, folders, dialogStore, targetIds]
  );

  const handleChange = useCallback(
    (e: ChangeEvent<HTMLSelectElement>) => {
      setShowCustomLocation(readDirectoryChoice(e.currentTarget.value, folders).kind === 'custom');
    },
    [folders]
  );

  let customLocation: React.ReactNode = null;
  if (showCustomLocation) {
    customLocation = (
      <div className="nf-subItem">
        <label>{chrome.i18n.getMessage('moveNewPath')}</label>
        <input type="text" name="location" defaultValue={dialogStore.directory} autoFocus />
      </div>
    );
  }

  return (
    <Dialog onClose={handleClose}>
      <div className="nf-notifi">
        <form onSubmit={handleSubmit}>
          {customLocation}
          <DirectorySelect
            folders={folders}
            knownDirectories={client?.knownDirectories}
            showCustomOption={true}
            defaultValue={-2}
            onChange={handleChange}
          />
          <div className="nf-subItem">
            <input type="submit" value={chrome.i18n.getMessage('DLG_BTN_APPLY')} />
            <input
              onClick={handleClose}
              type="button"
              value={chrome.i18n.getMessage('DLG_BTN_CANCEL')}
            />
          </div>
        </form>
      </div>
    </Dialog>
  );
});

export default MoveDialog;
