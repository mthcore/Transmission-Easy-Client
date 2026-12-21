import { getRoot, types } from 'mobx-state-tree';
import ListSelectStore from './ListSelectStore';
import {
  createColumnSorter,
  torrentColumnMap,
  torrentSpecialHandlers,
} from '../tools/sortByColumn';
import type { ITorrentStore } from './TorrentStore';
import searchNormalize from '../tools/searchNormalize';

const customLabels = ['ALL', 'DL', 'SEEDING', 'COMPL', 'ACTIVE', 'INACTIVE', 'PAUSED'] as const;

const NO_LABEL = 'NO_LABEL';

const sortTorrents = createColumnSorter(torrentColumnMap, torrentSpecialHandlers);

interface Filter {
  label: string;
  custom: boolean;
}

const TorrentListStore = types
  .compose('TorrentListStore', ListSelectStore, types.model({}))
  .views((self) => {
    let lastIds: number[] = [];

    return {
      get filters(): Filter[] {
        // client is types.maybe on RootStore: state can be 'done' with client
        // still undefined when the initial bg sync failed — render must not crash
        const rootStore = getRoot<{
          client?: { torrents: Map<number, ITorrentStore> };
        }>(self);

        const result: Filter[] = [];
        customLabels.forEach((label) => result.push({ label, custom: true }));

        if (!rootStore.client) return result;

        // Collect unique labels from all torrents
        const labelSet = new Set<string>();
        for (const torrent of rootStore.client.torrents.values()) {
          const labels = torrent.labels;
          if (labels) {
            for (const label of labels) {
              if (label) labelSet.add(label);
            }
          }
        }

        if (labelSet.size > 0) {
          // Add "No Label" filter
          result.push({ label: NO_LABEL, custom: true });
          // Add each unique label as a non-custom filter
          const sorted = Array.from(labelSet).sort((a, b) => a.localeCompare(b));
          for (const label of sorted) {
            result.push({ label, custom: false });
          }
        }

        return result;
      },
      get filteredTorrents(): ITorrentStore[] {
        // Same maybe-guard as filters: config and client may not be attached yet
        const rootStore = getRoot<{
          config?: {
            selectedLabel: { label: string; custom: boolean };
            hideSeedingTorrents: boolean;
            hideFinishedTorrents: boolean;
            searchQuery: string;
          };
          client?: {
            torrents: Map<number, ITorrentStore>;
          };
        }>(self);
        if (!rootStore.config || !rootStore.client) return [];
        const filter = rootStore.config.selectedLabel;

        const result: ITorrentStore[] = [];
        for (const torrent of rootStore.client.torrents.values()) {
          if (filter.custom) {
            switch (filter.label) {
              case 'ALL': {
                result.push(torrent);
                break;
              }
              case 'DL': {
                if (torrent.isDownloading) {
                  result.push(torrent);
                }
                break;
              }
              case 'SEEDING': {
                if (torrent.isSeeding) {
                  result.push(torrent);
                }
                break;
              }
              case 'COMPL': {
                if (torrent.isCompleted) {
                  result.push(torrent);
                }
                break;
              }
              case 'ACTIVE': {
                if (torrent.isActive) {
                  result.push(torrent);
                }
                break;
              }
              case 'INACTIVE': {
                if (!torrent.isActive) {
                  result.push(torrent);
                }
                break;
              }
              case 'PAUSED': {
                // Stopped by the user or by a seed limit; INACTIVE also holds
                // running torrents that merely transfer nothing right now
                if (torrent.isStopped) {
                  result.push(torrent);
                }
                break;
              }
              case NO_LABEL: {
                if (!torrent.labels || torrent.labels.length === 0) {
                  result.push(torrent);
                }
                break;
              }
            }
          } else {
            // Filter by torrent label
            if (torrent.labels && torrent.labels.includes(filter.label)) {
              result.push(torrent);
            }
          }
        }

        const { hideSeedingTorrents, hideFinishedTorrents, searchQuery } = rootStore.config;
        let filtered = result;

        if (hideSeedingTorrents || hideFinishedTorrents) {
          filtered = filtered.filter((torrent) => {
            if (hideSeedingTorrents && torrent.isSeeding) {
              return false;
            }
            // What the list calls finished: stopped with nothing left to get,
            // or stopped by the daemon at its seeding limit. Transmission's
            // own flag is only the second, so torrents shown as finished stayed
            if (
              hideFinishedTorrents &&
              (torrent.isFinished || (torrent.isStopped && torrent.percentDone === 1))
            ) {
              return false;
            }
            return true;
          });
        }

        if (searchQuery) {
          // Diacritic-insensitive, like the name sort: a plain toLowerCase
          // match meant 'amelie' could not find 'Amélie'
          const query = searchNormalize(searchQuery);
          filtered = filtered.filter((torrent) => searchNormalize(torrent.name).includes(query));
        }

        return filtered;
      },
      get sortedTorrents(): ITorrentStore[] {
        const rootStore = getRoot<{
          config?: {
            torrentsSort: { by: string; direction: 1 | -1 };
          };
        }>(self);
        if (!rootStore.config) return [];
        const { by, direction } = rootStore.config.torrentsSort;
        return sortTorrents(
          this.filteredTorrents as unknown as { [key: string]: unknown }[],
          by,
          direction
        ) as unknown as ITorrentStore[];
      },
      /** The same array while the order is the same: most news of a torrent does not move it */
      get sortedTorrentIds(): number[] {
        const ids = this.sortedTorrents.map((torrent) => torrent.id);
        if (ids.length !== lastIds.length || ids.some((id, i) => id !== lastIds[i])) lastIds = ids;
        return lastIds;
      },
      get visibleCount(): number {
        return this.filteredTorrents.length;
      },
      /** Whether a category or a search, both in sight, leaves torrents out */
      get isNarrowed(): boolean {
        const { config } = getRoot<{
          config?: { selectedLabel: { label: string; custom: boolean }; searchQuery: string };
        }>(self);
        if (!config) return false;
        const { label, custom } = config.selectedLabel;
        return !!config.searchQuery || !custom || label !== 'ALL';
      },
      get _sortedIds(): number[] {
        return this.sortedTorrentIds;
      },
    };
  })
  .actions((self) => {
    return {
      afterCreate() {
        self.startSortedIdsWatcher();
      },
      beforeDestroy() {
        self.stopSortedIdsWatcher();
      },
    };
  });

export default TorrentListStore;
