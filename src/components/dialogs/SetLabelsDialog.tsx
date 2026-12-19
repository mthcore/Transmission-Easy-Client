import type { FormEvent } from 'react';
import React, { useCallback } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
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
    <Dialog onClose={handleClose}>
      <div className="nf-notifi">
        <form onSubmit={handleSubmit}>
          <div className="nf-subItem">
            <label>{getMessage('enterNewLabel')}</label>
            <input type="text" name="labels" defaultValue={dialogStore.currentLabels} autoFocus />
          </div>
          <div className="nf-subItem">
            <input type="submit" value={getMessage('DLG_BTN_APPLY')} />
            <input onClick={handleClose} type="button" value={getMessage('DLG_BTN_CANCEL')} />
          </div>
        </form>
      </div>
    </Dialog>
  );
});

export default SetLabelsDialog;
