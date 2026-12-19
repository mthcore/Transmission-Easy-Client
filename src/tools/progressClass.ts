interface TorrentState {
  hasError: boolean;
  isSeeding: boolean;
  isCompleted: boolean;
  isChecking: boolean;
}

/** The colour of a torrent's progress bar, as a class */
const progressClass = (torrent: TorrentState): string => {
  if (torrent.hasError) return 'error';
  if (torrent.isSeeding) return 'seeding';
  // A check runs its own progress over a torrent that may well be complete
  if (torrent.isCompleted && !torrent.isChecking) return 'complete';
  return 'downloading';
};

export default progressClass;
