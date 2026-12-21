import type { FormEvent } from 'react';
import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DirectorySelect, { readDirectoryChoice } from '../DirectorySelect';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import stripBidiControls from '../../tools/stripBidiControls';
import { useDialogClose } from '../../hooks/useDialogClose';
import { MAX_FETCH_SIZE, TORRENT_ADD_FAILED } from '../../constants';
import type { Folder } from '../../types/bg';
import withoutEllipsis from '../../tools/withoutEllipsis';
import { getMessage } from '../../tools/i18n';

interface PutFilesDialogStore {
  close: () => void;
  files: File[];
  setFiles: (files: File[]) => void;
  setReady: (ready: boolean) => void;
}

interface PutFilesDialogProps {
  dialogStore: PutFilesDialogStore;
}

const PutFilesDialog = observer(({ dialogStore }: PutFilesDialogProps) => {
  const rootStore = useRootStore();
  const config = rootStore?.config;
  const client = rootStore?.client;
  // Memoised: a fresh [] per render would rebuild the handlers below each time
  const folders = useMemo(() => (config?.folders as Folder[] | undefined) ?? [], [config?.folders]);
  // Only configured folders decide whether to ask: a drop with none sends at
  // once, and the destinations torrents use are offered when the dialog shows
  const hasDirectorySelect = folders.length > 0;
  const autoSubmittedRef = useRef(false);
  const [sending, setSending] = useState(false);
  const handleClose = useDialogClose(dialogStore);

  const handleSubmit = useCallback(
    (e?: FormEvent<HTMLFormElement>) => {
      let directory: string | undefined = undefined;
      if (e) {
        e.preventDefault();
        const form = e.currentTarget;

        const directorySelect = form.elements.namedItem('directory') as HTMLSelectElement | null;
        if (directorySelect) {
          const choice = readDirectoryChoice(directorySelect.value, folders);
          if (choice.kind === 'path') directory = choice.path;
        }
      }

      // Same size cap as the tab-fetch path: oversized files would be read
      // fully into memory before upload
      const files = dialogStore.files.filter((file: File) => file.size <= MAX_FETCH_SIZE);
      // Nothing to send: sendFiles([]) reached the daemon, added nothing and
      // still closed on a success path
      if (!dialogStore.files.length) {
        dialogStore.close();
        return;
      }
      if (files.length < dialogStore.files.length) {
        showError(getMessage('OV_FL_ERROR') || 'File too large', new Error('FILE_SIZE_EXCEEDED'));
        if (!files.length) {
          dialogStore.close();
          return;
        }
      }
      const urls = files.map((file: File) => URL.createObjectURL(file));
      const revokeAll = () => {
        for (const url of urls) {
          URL.revokeObjectURL(url);
        }
      };

      if (!client) {
        // Blob URLs were created but nothing will consume them
        revokeAll();
        showError(
          getMessage('OV_FL_ERROR') || 'Failed to send files',
          new Error('Client not ready')
        );
        dialogStore.close();
        return;
      }

      // Stay open until the background has read the blobs: closing immediately
      // let the popup document unload mid-transfer, which revokes the URLs and
      // silently loses the add
      setSending(true);
      client
        .sendFiles(urls, directory)
        .then(
          () => {
            revokeAll();
            dialogStore.close();
          },
          (err) => {
            revokeAll();
            // The background already notified a failed add
            if (err?.code !== TORRENT_ADD_FAILED) {
              showError(getMessage('OV_FL_ERROR') || 'Failed to send files', err);
            }
            dialogStore.close();
          }
        )
        .catch(() => {
          /* close() on a destroyed store */
        });
    },
    [client, folders, dialogStore]
  );

  // Auto-submit when there is no directory to choose. The ref, not the empty
  // dependency array, is what makes this idempotent: React runs a mount effect
  // twice under StrictMode, preserving refs across the remount, and a second
  // submit here uploads the same torrents again.
  useEffect(() => {
    if (!hasDirectorySelect && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      handleSubmit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { files } = dialogStore;
  const subject =
    files.length === 1
      ? stripBidiControls(files[0].name)
      : getMessage('selectedCount', [String(files.length)]);

  const directorySelect = hasDirectorySelect ? (
    <DirectorySelect folders={folders} knownDirectories={client?.knownDirectories} />
  ) : null;

  return (
    <Dialog onClose={handleClose} title={withoutEllipsis(getMessage('Open_file'))}>
      <form onSubmit={handleSubmit}>
        <div className="dialog-main">
          <p className="dialog-subject" title={subject}>
            {subject}
          </p>
          {directorySelect}
        </div>
        <div className="dialog-foot">
          <button type="button" onClick={handleClose}>
            {getMessage('DLG_BTN_CANCEL')}
          </button>
          <button type="submit" className="primary" disabled={sending} data-autofocus>
            {sending ? '...' : getMessage('add')}
          </button>
        </div>
      </form>
    </Dialog>
  );
});

export default PutFilesDialog;
