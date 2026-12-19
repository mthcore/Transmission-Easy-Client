import type { FormEvent } from 'react';
import React, { useCallback, useMemo } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import DirectorySelect, { readDirectoryChoice } from '../DirectorySelect';
import useRootStore from '../../hooks/useRootStore';
import showError from '../../tools/showError';
import parseLabels from '../../tools/parseLabels';
import { useDialogClose } from '../../hooks/useDialogClose';
import { TORRENT_ADD_FAILED } from '../../constants';
import type { SendFilesOptions } from '../../types/messages';
import { getMessage } from '../../tools/i18n';

interface Folder {
  name?: string;
  path: string;
}

interface PutUrlDialogStore {
  close: () => void;
}

interface PutUrlDialogProps {
  dialogStore: PutUrlDialogStore;
}

/**
 * Read the add options off the form. Only a choice the user actually made is
 * sent: an untouched field leaves the daemon's own default in charge (its
 * "start added torrents" setting, normal priority, no labels).
 */
function readOptions(form: HTMLFormElement): SendFilesOptions | undefined {
  const options: SendFilesOptions = {};

  const startMode = (form.elements.namedItem('startMode') as HTMLSelectElement | null)?.value;
  if (startMode === 'start') options.paused = false;
  else if (startMode === 'paused') options.paused = true;

  const priority = Number(
    (form.elements.namedItem('bandwidthPriority') as HTMLSelectElement | null)?.value
  );
  if (priority === 1 || priority === -1) options.bandwidthPriority = priority;

  const sequential = (form.elements.namedItem('sequentialDownload') as HTMLSelectElement | null)
    ?.value;
  if (sequential) options.sequentialDownload = sequential === 'yes';

  const labelsInput = form.elements.namedItem('labels') as HTMLInputElement | null;
  const labels = labelsInput ? parseLabels(labelsInput.value) : [];
  if (labels.length) options.labels = labels;

  return Object.keys(options).length ? options : undefined;
}

const PutUrlDialog = observer(({ dialogStore }: PutUrlDialogProps) => {
  const rootStore = useRootStore();
  const config = rootStore?.config;
  const client = rootStore?.client;
  const handleClose = useDialogClose(dialogStore);
  const canAddLabels = Boolean(client?.settings?.features.addLabels);
  const canDownloadInOrder = Boolean(client?.settings?.features.sequentialDownload);
  // Memoised: a fresh [] per render would rebuild the handlers below each time
  const folders = useMemo(() => (config?.folders as Folder[] | undefined) ?? [], [config?.folders]);

  const handleSubmit = useCallback(
    (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;

      const urlInput = form.elements.namedItem('url') as HTMLInputElement;
      const url = urlInput.value.trim();
      if (!url) {
        // Whitespace passes the `required` check (spaces count as a value), so
        // a silent return here looked like a dead OK button — clear the field
        // and let the browser's own validation bubble explain
        urlInput.value = '';
        form.reportValidity();
        return;
      }

      const urls = [url];

      // Default, or a configured folder gone from under the dialog: the
      // daemon's default directory
      let directory: string | undefined = undefined;
      const directorySelect = form.elements.namedItem('directory') as HTMLSelectElement | null;
      if (directorySelect) {
        const choice = readDirectoryChoice(directorySelect.value, folders);
        if (choice.kind === 'path') directory = choice.path;
      }

      client?.sendFiles(urls, directory, readOptions(form)).catch((err) => {
        // The background already notified this one
        if (err?.code === TORRENT_ADD_FAILED) return;
        showError(getMessage('OV_FL_ERROR') || 'Failed to add torrent', err);
      });

      dialogStore.close();
    },
    [client, folders, dialogStore]
  );

  return (
    <Dialog onClose={handleClose}>
      <div className="nf-notifi">
        <form onSubmit={handleSubmit}>
          <div className="nf-subItem">
            <label>{getMessage('Paste_a_torrent_URL')}</label>
            <input type="text" name="url" autoFocus required />
          </div>
          <DirectorySelect folders={folders} knownDirectories={client?.knownDirectories} />
          {/* Folded, so the dialog stays as small as a field and two buttons */}
          <details className="add-options">
            <summary>{getMessage('options')}</summary>
            <div className="add-options-grid">
              <div className="nf-subItem">
                <label>{getMessage('addStartMode')}</label>
                <select name="startMode" defaultValue="">
                  <option value="">{getMessage('serverDefault')}</option>
                  <option value="start">{getMessage('startNow')}</option>
                  <option value="paused">{getMessage('OV_FL_PAUSED')}</option>
                </select>
              </div>
              <div className="nf-subItem">
                <label>{getMessage('FI_COL_PRIO')}</label>
                <select name="bandwidthPriority" defaultValue="0">
                  <option value="1">{getMessage('MF_HIGH')}</option>
                  <option value="0">{getMessage('MF_NORMAL')}</option>
                  <option value="-1">{getMessage('MF_LOW')}</option>
                </select>
              </div>
              {canDownloadInOrder && (
                <div className="nf-subItem">
                  <label>{getMessage('sequentialDownload')}</label>
                  <select name="sequentialDownload" defaultValue="">
                    <option value="">{getMessage('serverDefault')}</option>
                    <option value="yes">{getMessage('optionYes')}</option>
                    <option value="no">{getMessage('optionNo')}</option>
                  </select>
                </div>
              )}
              {canAddLabels && (
                <div className="nf-subItem">
                  <label>{getMessage('OV_COL_LABEL')}</label>
                  <input type="text" name="labels" />
                </div>
              )}
            </div>
          </details>
          <div className="nf-subItem">
            <input type="submit" value={getMessage('DLG_BTN_OK')} />
            <input onClick={handleClose} type="button" value={getMessage('DLG_BTN_CANCEL')} />
          </div>
        </form>
      </div>
    </Dialog>
  );
});

export default PutUrlDialog;
