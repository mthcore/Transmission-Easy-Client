import type { FormEvent } from 'react';
import React, { useState } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import useRootStore from '../../hooks/useRootStore';
import { useDialogClose } from '../../hooks/useDialogClose';
import report from '../../tools/reportAction';
import { kilobytesPerSecond, megabytesPerSecond } from '../../tools/format';
import { getSpeedLimit, setSpeedLimit } from '../../tools/speedLimits';
import type { SpeedType } from '../../tools/speedLimits';
import { getMessage } from '../../tools/i18n';

const KILO = 1;
const MEGA = 1000;
// Older daemons hold the limit in bytes, on 32 bits
const MAX_LIMIT = 4_000_000;

interface SpeedLimitDialogProps {
  dialogStore: { close: () => void; direction: SpeedType; isAlt: boolean };
}

/** A speed limit the menu of the footer does not offer */
const SpeedLimitDialog = observer(({ dialogStore }: SpeedLimitDialogProps) => {
  const { direction, isAlt } = dialogStore;
  const client = useRootStore()?.client;
  const handleClose = useDialogClose(dialogStore);

  // Read once: a refresh must not replace what is being typed
  const [current] = useState(() =>
    client?.settings ? getSpeedLimit(client.settings, direction, isAlt) : 0
  );
  const [unit, setUnit] = useState(current > 0 && current < MEGA ? KILO : MEGA);
  const [value, setValue] = useState(() => (current > 0 ? String(current / unit) : ''));

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const limit = Math.round(Number(value) * unit);
    // The field refuses these first; a limit of 0 would stall every transfer
    if (!client || !(limit >= 1 && limit <= MAX_LIMIT)) return;
    report(setSpeedLimit(client, direction, isAlt, limit));
    dialogStore.close();
  };

  const title = getMessage(direction === 'download' ? 'DT_DOWNLOAD_LIMIT' : 'DT_UPLOAD_LIMIT');

  return (
    <Dialog onClose={handleClose} title={title}>
      <form onSubmit={handleSubmit}>
        <div className="dialog-main">
          {isAlt && <p className="dialog-subject">{getMessage('altSpeedEnable')}</p>}
          <div className="dialog-field speed-limit">
            <input
              type="number"
              name="limit"
              aria-label={title}
              required
              min={1 / unit}
              max={MAX_LIMIT / unit}
              step="any"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              onFocus={(e) => e.target.select()}
            />
            <select
              name="unit"
              aria-label={getMessage('navSpeed')}
              value={unit}
              onChange={(e) => setUnit(Number(e.target.value))}
            >
              <option value={KILO}>{kilobytesPerSecond()}</option>
              <option value={MEGA}>{megabytesPerSecond()}</option>
            </select>
          </div>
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

export default SpeedLimitDialog;
