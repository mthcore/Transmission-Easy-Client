import type { KeyboardEvent } from 'react';
import React, { useState, useEffect, useCallback, useMemo, useId } from 'react';
import { observer } from 'mobx-react';
import Dialog from './Dialog';
import { useDialogClose } from '../../hooks/useDialogClose';
import useRootStore from '../../hooks/useRootStore';
import { useResizableColumns } from '../../hooks/useResizableColumns';
import type { PeerData, TorrentDetailData } from '../../bg/TorrentService';
import TorrentDetailsInfoTab from './tabs/TorrentDetailsInfoTab';
import TorrentDetailsPeersTab from './tabs/TorrentDetailsPeersTab';
import TorrentDetailsTrackersTab from './tabs/TorrentDetailsTrackersTab';
import TorrentDetailsLimitsTab, { type TorrentLimits } from './tabs/TorrentDetailsLimitsTab';
import showError from '../../tools/showError';
import stripBidiControls from '../../tools/stripBidiControls';
import type { TorrentId } from '../../types';
import type { Torrent } from '../../types/stores';
import { getMessage } from '../../tools/i18n';

interface RootStore {
  client: {
    settings: { features: { trackerList: boolean } } | null;
    getPeers: (id: number) => Promise<PeerData[]>;
    getTorrentDetails: (id: number) => Promise<TorrentDetailData>;
    setTrackerList: (ids: TorrentId[], trackerList: string) => Promise<void>;
    setSeedLimits: (
      ids: TorrentId[],
      seedRatioMode: number,
      seedRatioLimit: number,
      seedIdleMode: number,
      seedIdleLimit: number
    ) => Promise<void>;
    setTorrentLimits: (ids: TorrentId[], limits: SpeedLimits) => Promise<void>;
  };
  config: {
    detailPeerWidths: Record<string, number>;
    setDetailPeerWidths: (widths: Record<string, number>) => void;
  };
}

interface TorrentDetailsDialogStore {
  close: () => void;
  torrent: Torrent | null;
}

interface TorrentDetailsDialogProps {
  dialogStore: TorrentDetailsDialogStore;
}

type TabId = 'info' | 'peers' | 'trackers' | 'limits';

/** The daemon takes the limits in two requests; only the one that changed is sent */
const SPEED_KEYS = [
  'honorsSessionLimits',
  'downloadLimited',
  'downloadLimit',
  'uploadLimited',
  'uploadLimit',
  'peerLimit',
] as const;
const SEED_KEYS = ['seedRatioMode', 'seedRatioLimit', 'seedIdleMode', 'seedIdleLimit'] as const;

type SpeedLimits = Pick<TorrentLimits, (typeof SPEED_KEYS)[number]>;

const pick = <K extends keyof TorrentLimits>(
  source: TorrentLimits,
  keys: readonly K[]
): Pick<TorrentLimits, K> =>
  Object.fromEntries(keys.map((key) => [key, source[key]])) as Pick<TorrentLimits, K>;

const TorrentDetailsDialog = observer(({ dialogStore }: TorrentDetailsDialogProps) => {
  const torrent = dialogStore.torrent;
  const handleClose = useDialogClose(dialogStore);
  const rootStore = useRootStore() as unknown as RootStore;
  const [activeTab, setActiveTab] = useState<TabId>('info');
  const [peers, setPeers] = useState<PeerData[]>([]);
  const [peersLoading, setPeersLoading] = useState(false);
  const [details, setDetails] = useState<TorrentDetailData | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  const [detailsError, setDetailsError] = useState(false);

  // What the server holds, and what is being edited: the two tabs that can be
  // applied compare them, so that there is nothing to apply until a change
  const [savedTrackers, setSavedTrackers] = useState('');
  const [trackerListText, setTrackerListText] = useState('');
  const [savedLimits, setSavedLimits] = useState<TorrentLimits | null>(null);
  const [limits, setLimits] = useState<TorrentLimits | null>(null);
  const [saving, setSaving] = useState(false);

  // Resizable columns
  const defaultPeerWidths = useMemo(
    () => ({ ip: 150, client: 156, pct: 56, dl: 92, ul: 92, flags: 80 }),
    []
  );
  const peerResize = useResizableColumns({
    defaultWidths: defaultPeerWidths,
    savedWidths: rootStore.config.detailPeerWidths,
    onSave: (w) => rootStore.config.setDetailPeerWidths(w),
  });
  const torrentId = torrent?.id;

  // The torrent was removed elsewhere while the dialog was open: destroy the
  // store entry, or it stays in rootStore.dialogs forever with no handler to
  // close it (and keeps swallowing Escape for the rest of the session)
  useEffect(() => {
    // Only close when the torrent is really gone. dialogStore.torrent is also
    // undefined while rootStore.client is momentarily unset (a bg resync after
    // the server config broke), and closing on that blip threw away whatever
    // the user was editing.
    if (rootStore?.client && !torrent) {
      handleClose();
    }
  }, [torrent, handleClose, rootStore?.client]);

  // Numeric ids are session scoped: after a daemon restart the id this dialog
  // was opened on can belong to a DIFFERENT torrent. The dialog then showed the
  // new one while its forms still held the old one's trackers and limits, and
  // "Apply" wrote them onto the wrong torrent. Close instead, and address every
  // write by the hash captured at open.
  const [openedHash] = useState(() => torrent?.hashString);
  const currentHash = torrent?.hashString;
  useEffect(() => {
    if (openedHash && currentHash && currentHash !== openedHash) {
      handleClose();
    }
  }, [openedHash, currentHash, handleClose]);
  const writeIds = useMemo<TorrentId[]>(
    () => (openedHash ? [openedHash] : torrentId != null ? [torrentId] : []),
    [openedHash, torrentId]
  );

  useEffect(() => {
    if (torrentId == null) return;
    setPeersLoading(true);
    rootStore.client?.getPeers(torrentId).then(
      (data) => {
        setPeers(data);
        setPeersLoading(false);
      },
      () => setPeersLoading(false)
    );
  }, [torrentId, rootStore.client]);

  const fetchDetails = useCallback(
    (initFields: boolean) => {
      if (torrentId == null) return;
      setDetailsLoading(true);
      rootStore.client?.getTorrentDetails(torrentId).then(
        (data) => {
          setDetails(data);
          // The edit fields only re-seed on load/retry — a background refetch
          // (after Apply) must not clobber what the user is typing
          if (initFields) {
            const current: TorrentLimits = {
              ...pick(data, SPEED_KEYS),
              ...pick(data, SEED_KEYS),
            };
            setSavedTrackers(data.trackerList);
            setTrackerListText(data.trackerList);
            setSavedLimits(current);
            setLimits(current);
          }
          setDetailsError(false);
          setDetailsLoading(false);
        },
        () => {
          // Without an error state the Trackers and Limits tabs rendered
          // permanently blank with no explanation and no way to retry
          setDetailsError(true);
          setDetailsLoading(false);
        }
      );
    },
    [torrentId, rootStore.client]
  );

  useEffect(() => {
    fetchDetails(true);
  }, [fetchDetails]);

  const changed = (keys: readonly (keyof TorrentLimits)[]) =>
    !!limits && !!savedLimits && keys.some((key) => limits[key] !== savedLimits[key]);

  const handleLimitsChange = useCallback((patch: Partial<TorrentLimits>) => {
    setLimits((current) => current && { ...current, ...patch });
  }, []);

  const save = (request: Promise<unknown>, onSaved?: () => void) => {
    setSaving(true);
    request
      .then(onSaved, (err) => {
        showError(getMessage('OV_FL_ERROR') || 'Apply failed', err as Error);
      })
      .finally(() => setSaving(false));
  };

  const handleApplyTrackers = () => {
    if (!rootStore.client) return;
    save(rootStore.client.setTrackerList(writeIds, trackerListText), () => {
      setSavedTrackers(trackerListText);
      // The trackers above the editor come from the one-shot details snapshot:
      // without a refetch they stayed as before the edit, making a successful
      // apply look like a failure
      fetchDetails(false);
    });
  };

  const handleApplyLimits = () => {
    const { client } = rootStore;
    if (!client || !limits) return;
    // Each request is remembered on its own: when only one of the two is
    // refused, the other must not be offered again as a change
    const requests: Promise<unknown>[] = [];
    const remember = (part: Partial<TorrentLimits>) => () =>
      setSavedLimits((current) => current && { ...current, ...part });
    if (changed(SPEED_KEYS)) {
      const part = pick(limits, SPEED_KEYS);
      requests.push(client.setTorrentLimits(writeIds, part).then(remember(part)));
    }
    if (changed(SEED_KEYS)) {
      const part = pick(limits, SEED_KEYS);
      requests.push(
        client
          .setSeedLimits(
            writeIds,
            part.seedRatioMode,
            part.seedRatioLimit,
            part.seedIdleMode,
            part.seedIdleLimit
          )
          .then(remember(part))
      );
    }
    save(Promise.all(requests));
  };

  const tabsId = useId();

  if (!torrent) {
    return null;
  }

  const canEditTrackers = rootStore.client?.settings?.features.trackerList ?? false;
  const tabs: [TabId, string][] = [
    ['info', getMessage('DT_TAB_INFO')],
    ['peers', getMessage('OV_COL_PEERS') + (peersLoading ? '' : ` (${peers.length})`)],
    [
      'trackers',
      getMessage('DT_TAB_TRACKERS') + (details ? ` (${details.trackerStats.length})` : ''),
    ],
    ['limits', getMessage('panelLimits')],
  ];

  const handleTabKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const forward = (e.key === 'ArrowRight') === (document.documentElement.dir !== 'rtl');
    const index = tabs.findIndex(([id]) => id === activeTab);
    const [next] = tabs[(index + (forward ? 1 : tabs.length - 1)) % tabs.length];
    setActiveTab(next);
    document.getElementById(`${tabsId}-${next}`)?.focus();
  };

  // The two tabs that can be applied, and only once there is something in them
  let form: { dirty: boolean; undo: () => void; apply: () => void } | null = null;
  if (activeTab === 'trackers' && details && canEditTrackers) {
    form = {
      dirty: trackerListText !== savedTrackers,
      undo: () => setTrackerListText(savedTrackers),
      apply: handleApplyTrackers,
    };
  } else if (activeTab === 'limits' && limits) {
    form = {
      dirty: changed(SPEED_KEYS) || changed(SEED_KEYS),
      undo: () => setLimits(savedLimits),
      apply: handleApplyLimits,
    };
  }

  return (
    <Dialog
      onClose={handleClose}
      title={stripBidiControls(torrent.name)}
      className="torrent-details-dialog"
    >
      <div
        className="props-tabs"
        role="tablist"
        aria-label={getMessage('properties')}
        onKeyDown={handleTabKey}
      >
        {tabs.map(([id, label]) => (
          <button
            key={id}
            id={`${tabsId}-${id}`}
            type="button"
            role="tab"
            aria-selected={activeTab === id}
            aria-controls={`${tabsId}-panel`}
            tabIndex={activeTab === id ? 0 : -1}
            onClick={() => setActiveTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div
        className="props-panel"
        role="tabpanel"
        id={`${tabsId}-panel`}
        aria-labelledby={`${tabsId}-${activeTab}`}
      >
        {/* A failed details fetch used to leave the Trackers and Limits tabs
            permanently blank with no explanation */}
        {detailsError && !detailsLoading && (
          <div className="dialog-error-inline" role="alert">
            <span>{getMessage('OV_FL_ERROR')}</span>{' '}
            <button type="button" onClick={() => fetchDetails(true)}>
              {getMessage('errorRetry')}
            </button>
          </div>
        )}

        {activeTab === 'info' && <TorrentDetailsInfoTab torrent={torrent} details={details} />}

        {activeTab === 'peers' && (
          <TorrentDetailsPeersTab
            peers={peers}
            loading={peersLoading}
            peersFrom={details?.peersFrom ?? null}
            widths={peerResize.widths}
            getResizeProps={peerResize.getResizeProps}
          />
        )}

        {activeTab === 'trackers' && details && (
          <TorrentDetailsTrackersTab
            trackers={details.trackerStats}
            trackerListText={trackerListText}
            onTrackerListChange={setTrackerListText}
            canEditTrackers={canEditTrackers}
          />
        )}

        {activeTab === 'limits' && limits && (
          <TorrentDetailsLimitsTab values={limits} onChange={handleLimitsChange} />
        )}

        {detailsLoading && !details && activeTab !== 'peers' && (
          <p className="props-note">{getMessage('loading')}</p>
        )}
      </div>

      {form && (
        <div className="dialog-foot">
          <button type="button" disabled={!form.dirty || saving} onClick={form.undo}>
            {getMessage('DLG_BTN_CANCEL')}
          </button>
          <button
            type="button"
            className="primary"
            disabled={!form.dirty || saving}
            onClick={form.apply}
          >
            {getMessage('DLG_BTN_APPLY')}
          </button>
        </div>
      )}
    </Dialog>
  );
});

export default TorrentDetailsDialog;
