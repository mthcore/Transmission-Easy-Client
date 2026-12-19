import React from 'react';
import { observer } from 'mobx-react';
import useRootStore from '../hooks/useRootStore';
import { getMessage } from '../tools/i18n';

/**
 * Said in place of a list the search or the category emptied. Not for a server
 * without torrents: that looks the same as one that has not answered yet.
 */
const NoMatch = observer(() => {
  const rootStore = useRootStore();
  if (!rootStore.client?.torrents?.size || rootStore.torrentList.sortedTorrents.length) return null;

  return (
    <p className="no-match" role="status">
      {getMessage('noMatchingTorrents')}
    </p>
  );
});

export default NoMatch;
