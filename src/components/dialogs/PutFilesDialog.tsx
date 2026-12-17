import React, { useCallback, useEffect, useRef, useState, FormEvent, useMemo } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DirectorySelect, { readDirectoryChoice } from '../DirectorySelect';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import { useDialogClose } from '../../hooks/useDialogClose';
import { MAX_FETCH_SIZE, TORRENT_ADD_FAILED } from '../../constants';
import type { Folder } from '../../types/bg';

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
        showError(
          chrome.i18n.getMessage('OV_FL_ERROR') || 'File too large',
          new Error('FILE_SIZE_EXCEEDED')
        );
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
          chrome.i18n.getMessage('OV_FL_ERROR') || 'Failed to send files',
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
              showError(chrome.i18n.getMessage('OV_FL_ERROR') || 'Failed to send files', err);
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

  const directorySelect = hasDirectorySelect ? (
    <DirectorySelect folders={folders} knownDirectories={client?.knownDirectories} />
  ) : null;

  return (
    <Dialog onClose={handleClose}>
      <div className="nf-notifi">
        <form onSubmit={handleSubmit}>
          {directorySelect}
          <div className="nf-subItem">
            <input
              type="submit"
              value={sending ? '...' : chrome.i18n.getMessage('DLG_BTN_OK')}
              disabled={sending}
              autoFocus
            />
            {/* Cancel stays enabled during send: disabling every control
                dropped focus to <body> (the Tab trap then walked the page
                behind the modal) and Escape closed the dialog anyway — the
                transfer itself completes either way, the blobs belong to the
                document, not the dialog */}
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

export default PutFilesDialog;
