import type { TorrentId } from '../types';

/**
 * The torrent that was asked for, in an answer of the daemon. The popup asks by
 * hash, since an id goes to another torrent once the daemon restarts: the
 * request must therefore include `hashString` in its fields.
 */
function findTorrent<T extends { id: number; hashString?: string }>(
  torrents: T[],
  id: TorrentId
): T | undefined {
  return torrents.find((torrent) => torrent.id === id || torrent.hashString === id);
}

export default findTorrent;
