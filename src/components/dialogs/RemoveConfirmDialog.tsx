import type { FormEvent } from 'react';
import React, { useCallback } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DialogSubject from './DialogSubject';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import { useDialogClose } from '../../hooks/useDialogClose';
import useCapturedTorrentIds from '../../hooks/useCapturedTorrentIds';
import { getMessage } from '../../tools/i18n';

interface RemoveConfirmDialogStore {
  close: () => void;
  torrentIds: number[];
  deleteData: boolean;
}

interface RemoveConfirmDialogProps {
  dialogStore: RemoveConfirmDialogStore;
}

const RemoveConfirmDialog = observer(({ dialogStore }: RemoveConfirmDialogProps) => {
  const rootStore = useRootStore();
  const client = rootStore?.client;
  const handleClose = useDialogClose(dialogStore);

  // Hashes captured the moment the dialog opens — see useCapturedTorrentIds.
  // Here the stake is highest: "delete with data" on a reassigned id would
  // destroy a different torrent's files.
  const removalIds = useCapturedTorrentIds(dialogStore.torrentIds);

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();

      if (!client) return;

      const removeMethod = dialogStore.deleteData
        ? client.torrentsRemoveTorrentFiles
        : client.torrentsRemoveTorrent;

      removeMethod(removalIds).catch((err) => {
        showError(getMessage('OV_FL_ERROR') || 'Failed to remove torrent', err);
      });

      dialogStore.close();
    },
    [client, dialogStore, removalIds]
  );

  const { deleteData } = dialogStore;
  const several = dialogStore.torrentIds.length > 1;
  let title = getMessage(several ? 'removeMany' : 'removeOne');
  if (deleteData) title = getMessage(several ? 'removeDataMany' : 'removeDataOne');

  return (
    <Dialog onClose={handleClose} title={title} isAlert>
      <form onSubmit={handleSubmit}>
        <div className="dialog-main">
          <DialogSubject torrentIds={dialogStore.torrentIds} />
          <p>
            {deleteData ? (
              <strong>{getMessage('removeErasesData')}</strong>
            ) : (
              getMessage('removeKeepsData')
            )}
          </p>
        </div>
        <div className="dialog-foot">
          <button type="button" onClick={handleClose} data-autofocus>
            {getMessage('DLG_BTN_CANCEL')}
          </button>
          <button type="submit" className="danger">
            {getMessage('ML_REMOVE')}
          </button>
        </div>
      </form>
    </Dialog>
  );
});

export default RemoveConfirmDialog;
