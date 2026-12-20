import type { FormEvent } from 'react';
import React, { useCallback } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import { useDialogClose } from '../../hooks/useDialogClose';
import useCapturedTorrentIds from '../../hooks/useCapturedTorrentIds';
import { getMessage } from '../../tools/i18n';

interface RenameDialogStore {
  close: () => void;
  path: string;
  name: string;
  torrentIds: number[];
}

interface RenameDialogProps {
  dialogStore: RenameDialogStore;
}

const RenameDialog = observer(({ dialogStore }: RenameDialogProps) => {
  const rootStore = useRootStore();
  const client = rootStore?.client;
  const handleClose = useDialogClose(dialogStore);
  const targetIds = useCapturedTorrentIds(dialogStore.torrentIds);

  const handleSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;

      const nameInput = form.elements.namedItem('name') as HTMLInputElement;
      const name = nameInput.value.trim();

      // An empty name is never valid — the daemon rejects it, and the only
      // trace was a generic error toast after the dialog had already closed.
      // Keep the dialog open, like MoveDialog does for an empty location.
      if (!name) {
        // A bare return gave no feedback at all; the browser's own validation
        // bubble says why, next to the field
        nameInput.value = '';
        form.reportValidity();
        return;
      }
      // Unchanged: nothing to send
      if (name === dialogStore.name) {
        dialogStore.close();
        return;
      }

      client
        ?.rename(targetIds, dialogStore.path, name)
        .then(() => {
          // An open file list is not polled on a paused or finished torrent:
          // it kept the old name, and renaming again sent a path that no
          // longer existed
          (
            rootStore as { fileList?: { fetchFiles?: () => unknown } } | null
          )?.fileList?.fetchFiles?.();
        })
        .catch((err) => {
          showError(getMessage('OV_FL_ERROR') || 'Failed to rename', err);
        });

      dialogStore.close();
    },
    [client, dialogStore, targetIds, rootStore]
  );

  return (
    <Dialog onClose={handleClose} title={getMessage('rename')}>
      <form onSubmit={handleSubmit}>
        <div className="dialog-main">
          <label className="dialog-field">
            <span>{getMessage('renameText')}</span>
            <input type="text" name="name" defaultValue={dialogStore.name} />
          </label>
        </div>
        <div className="dialog-foot">
          <button type="button" onClick={handleClose}>
            {getMessage('DLG_BTN_CANCEL')}
          </button>
          <button type="submit" className="primary">
            {getMessage('rename')}
          </button>
        </div>
      </form>
    </Dialog>
  );
});

export default RenameDialog;
