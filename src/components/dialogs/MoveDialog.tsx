import type { FormEvent, ChangeEvent } from 'react';
import React, { useCallback, useState, useMemo } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DialogSubject from './DialogSubject';
import DirectorySelect, { readDirectoryChoice } from '../DirectorySelect';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import { useDialogClose } from '../../hooks/useDialogClose';
import useCapturedTorrentIds from '../../hooks/useCapturedTorrentIds';
import type { Folder } from '../../types/bg';
import { getMessage } from '../../tools/i18n';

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
          getMessage('OV_FL_ERROR') || 'Failed to move torrent',
          new Error('No destination selected')
        );
        return;
      }

      client?.torrentSetLocation(targetIds, location).catch((err) => {
        showError(getMessage('OV_FL_ERROR') || 'Failed to move torrent', err);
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
      <label className="dialog-field">
        <span>{getMessage('moveNewPath')}</span>
        <input type="text" name="location" defaultValue={dialogStore.directory} data-autofocus />
      </label>
    );
  }

  return (
    <Dialog onClose={handleClose} title={getMessage('move')}>
      <form onSubmit={handleSubmit}>
        <div className="dialog-main">
          <DialogSubject torrentIds={dialogStore.torrentIds} />
          <DirectorySelect
            folders={folders}
            knownDirectories={client?.knownDirectories}
            showCustomOption={true}
            defaultValue={-2}
            onChange={handleChange}
          />
          {customLocation}
        </div>
        <div className="dialog-foot">
          <button type="button" onClick={handleClose}>
            {getMessage('DLG_BTN_CANCEL')}
          </button>
          <button type="submit" className="primary">
            {getMessage('move')}
          </button>
        </div>
      </form>
    </Dialog>
  );
});

export default MoveDialog;
