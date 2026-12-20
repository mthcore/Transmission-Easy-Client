import type { FormEvent } from 'react';
import React, { useCallback } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DialogSubject from './DialogSubject';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import { useDialogClose } from '../../hooks/useDialogClose';
import useCapturedTorrentIds from '../../hooks/useCapturedTorrentIds';
import parseLabels from '../../tools/parseLabels';
import { getMessage } from '../../tools/i18n';

interface SetLabelsDialogStore {
  close: () => void;
  currentLabels: string;
  torrentIds: number[];
}

interface SetLabelsDialogProps {
  dialogStore: SetLabelsDialogStore;
}

const SetLabelsDialog = observer(({ dialogStore }: SetLabelsDialogProps) => {
  const rootStore = useRootStore();
  const client = rootStore?.client;
  const handleClose = useDialogClose(dialogStore);
  const targetIds = useCapturedTorrentIds(dialogStore.torrentIds);

  const handleSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const labelsInput = form.elements.namedItem('labels') as HTMLInputElement;
      const labels = parseLabels(labelsInput.value);

      client?.setLabels(targetIds, labels).catch((err: Error) => {
        showError(getMessage('OV_FL_ERROR') || 'Failed to set labels', err);
      });

      dialogStore.close();
    },
    [client, dialogStore, targetIds]
  );

  return (
    <Dialog onClose={handleClose} title={getMessage('OV_COL_LABEL')}>
      <form onSubmit={handleSubmit}>
        <div className="dialog-main">
          <DialogSubject torrentIds={dialogStore.torrentIds} />
          <label className="dialog-field">
            <span>{getMessage('labelsHint')}</span>
            <input type="text" name="labels" defaultValue={dialogStore.currentLabels} />
          </label>
        </div>
        <div className="dialog-foot">
          <button type="button" onClick={handleClose}>
            {getMessage('DLG_BTN_CANCEL')}
          </button>
          <button type="submit" className="primary">
            {getMessage('DLG_BTN_APPLY')}
          </button>
        </div>
      </form>
    </Dialog>
  );
});

export default SetLabelsDialog;
