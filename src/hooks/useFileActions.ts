import { useMemo } from 'react';
import useRootStore from './useRootStore';
import report from '../tools/reportAction';

export interface FileActions {
  setPriority: (indexes: number[], priority: number) => void;
  setWanted: (indexes: number[], wanted: boolean) => void;
  setLevel: (indexes: number[], level: number) => void;
}

/** What can be done to files of the open list, given their positions in it */
export function useFileActions(): FileActions {
  const rootStore = useRootStore();

  return useMemo(() => {
    const send = async (
      action: (client: NonNullable<typeof rootStore.client>, id: number) => Promise<unknown>
    ) => {
      const { client, fileList } = rootStore;
      if (!client || !fileList) return;
      await action(client, fileList.id);
      // The list is only polled while the torrent is transferring, so on a
      // paused or finished one nothing else would ever show the change
      await fileList.fetchFiles();
    };

    return {
      setPriority: (indexes, priority) =>
        report(send((client, id) => client.filesSetPriority(id, indexes, priority))),
      // Independent of priority: excluding a file leaves the priority it will
      // have if it is included again
      setWanted: (indexes, wanted) =>
        report(send((client, id) => client.filesSetWanted(id, indexes, wanted))),
      /**
       * The choice of the priority column, where "do not download" stands among
       * the priorities: picking one of these is asking for the file
       */
      setLevel: (indexes, level) =>
        report(
          send(async (client, id) => {
            await client.filesSetWanted(id, indexes, level > 0);
            if (level > 0) await client.filesSetPriority(id, indexes, level);
          })
        ),
    };
  }, [rootStore]);
}
