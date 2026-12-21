import type { FormEvent } from 'react';
import React, { useCallback, useRef } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DialogSubject from './DialogSubject';
import { useDialogClose } from '../../hooks/useDialogClose';
import showError from '../../tools/showError';
import { getMessage } from '../../tools/i18n';

interface CopyMagnetUrlDialogStore {
  close: () => void;
  magnetLink: string;
  torrentIds: number[];
}

interface CopyMagnetUrlDialogProps {
  dialogStore: CopyMagnetUrlDialogStore;
}

const CopyMagnetUrlDialog = observer(({ dialogStore }: CopyMagnetUrlDialogProps) => {
  const handleClose = useDialogClose(dialogStore);
  // A second Enter or click while the first copy lands would close a window
  // already gone
  const copying = useRef(false);

  const handleSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;

      const magnetLinkInput = form.elements.namedItem('magnetLink') as HTMLInputElement;
      const magnetLink = magnetLinkInput.value;
      // Close only when the write actually landed: the clipboard API can
      // reject (Firefox permission, focus lost between click and write), and
      // closing anyway claimed success with nothing on the clipboard. On
      // failure the dialog stays open — the URI is right there to copy by hand.
      // Property access, not a rejected promise: without a clipboard object at
      // all this threw synchronously out of the submit handler, so nothing was
      // reported and the dialog never closed
      if (!navigator.clipboard) {
        magnetLinkInput.select();
        showError(getMessage('OV_FL_ERROR') || 'Copy failed', new Error('Clipboard unavailable'));
        return;
      }
      if (copying.current) return;
      copying.current = true;
      navigator.clipboard.writeText(magnetLink).then(
        () => dialogStore.close(),
        (err) => {
          copying.current = false;
          showError(getMessage('OV_FL_ERROR') || 'Copy failed', err as Error);
          magnetLinkInput.select();
        }
      );
    },
    [dialogStore]
  );

  return (
    <Dialog onClose={handleClose} title={getMessage('magnetUri')}>
      <form onSubmit={handleSubmit}>
        <div className="dialog-main">
          <DialogSubject torrentIds={dialogStore.torrentIds} />
          <div className="dialog-field">
            <input
              type="text"
              name="magnetLink"
              aria-label={getMessage('magnetUri')}
              defaultValue={dialogStore.magnetLink}
            />
          </div>
        </div>
        <div className="dialog-foot">
          <button type="button" onClick={handleClose}>
            {getMessage('DLG_BTN_CLOSE')}
          </button>
          <button type="submit" className="primary" data-autofocus>
            {getMessage('copy')}
          </button>
        </div>
      </form>
    </Dialog>
  );
});

export default CopyMagnetUrlDialog;
