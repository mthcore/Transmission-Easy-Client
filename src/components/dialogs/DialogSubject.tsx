import React, { useState } from 'react';
import useRootStore from '../../hooks/useRootStore';
import stripBidiControls from '../../tools/stripBidiControls';
import { getMessage } from '../../tools/i18n';

/**
 * What a window acts on: the name of the torrent, or how many are selected.
 *
 * Read once, when the window opens, for the same reason as
 * useCapturedTorrentIds: after a daemon restart the id can belong to another
 * torrent, and the window would name one while acting on the other.
 */
const DialogSubject = ({ torrentIds }: { torrentIds: readonly number[] }) => {
  const rootStore = useRootStore();
  const [name] = useState(() =>
    torrentIds.length === 1
      ? (rootStore?.client?.torrents?.get(torrentIds[0]) as { name?: string } | undefined)?.name
      : undefined
  );
  const count = torrentIds.length;
  if (count === 1 && !name) return null;

  // A name can carry bidi overrides that make an extension read as another
  const text = name ? stripBidiControls(name) : getMessage('selectedCount', [String(count)]);

  return (
    <p className="dialog-subject" title={text}>
      {text}
    </p>
  );
};

export default DialogSubject;
