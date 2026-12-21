/**
 * Background Script Message Types
 *
 * Discriminated union for all message types sent to the background script.
 * Each action has its own interface with required properties.
 */

import type { TorrentId } from './index';
import type { TorrentAddOptions } from '../bg/TorrentService';
import type { SeedTimeRule } from './seedTimeLimit';
import type { ServerConnection } from '../tools/serverUrl';

// Discriminated union of all message types
export type BgMessage =
  // Store sync messages
  | GetBgStoreDeltaMessage
  | GetConfigStoreMessage
  // Torrent list updates
  | UpdateTorrentListMessage
  // Torrent & queue actions (bulk by IDs)
  | IdActionMessage
  // File operations
  | SetPriorityMessage
  | SetWantedMessage
  | GetFileListMessage
  | GetFileStatesMessage
  | GetPeersMessage
  // Speed settings
  | SpeedEnabledMessage
  | SpeedValueMessage
  // Blocklist operations
  | BlocklistUrlMessage
  | BlocklistUpdateMessage
  // Session operations
  | UpdateSettingsMessage
  | ProbeServerMessage
  | SendFilesMessage
  | GetFreeSpaceMessage
  // Torrent modifications
  | RenameMessage
  | TorrentSetLocationMessage
  | SetLabelsMessage
  | SetBandwidthPriorityMessage
  | SessionNumberMessage
  | EncryptionMessage
  | IncompleteDirMessage
  | DefaultTrackersMessage
  | TorrentLimitsMessage
  | ScriptTorrentDoneFilenameMessage
  | ScriptTorrentAddedFilenameMessage
  | ScriptTorrentDoneSeedingFilenameMessage
  | PortTestMessage
  | PreferredTransportsMessage
  | GetTorrentDetailsMessage
  | SetTrackerListMessage
  // Bandwidth groups
  | GetGroupsMessage
  | SetSessionGroupMessage
  | SetTorrentGroupMessage
  | SetSeedLimitsMessage
  | SetSequentialDownloadMessage
  | GetSeedTimeTrackersMessage
  | PreviewSeedTimeRuleMessage;

// Store sync messages
export interface GetBgStoreDeltaMessage {
  action: 'getBgStoreDelta';
  /** The worker generation the page last synced with; null on its first sync */
  id: number | null;
  patchId: number | null;
}

export interface GetConfigStoreMessage {
  action: 'getConfigStore';
}

// Torrent list updates
export interface UpdateTorrentListMessage {
  action: 'updateTorrentList';
  force?: boolean;
}

// Torrent & queue actions that operate on IDs
type IdAction =
  | 'start'
  | 'forcestart'
  | 'stop'
  | 'recheck'
  | 'removetorrent'
  | 'removedatatorrent'
  | 'reannounce'
  | 'queueTop'
  | 'queueUp'
  | 'queueDown'
  | 'queueBottom';

export interface IdActionMessage {
  action: IdAction;
  ids: TorrentId[];
}

// File operations
export interface SetPriorityMessage {
  action: 'setPriority';
  id: TorrentId;
  level: number;
  fileIdxs: number[];
}

export interface SetWantedMessage {
  action: 'setWanted';
  id: TorrentId;
  wanted: boolean;
  fileIdxs: number[];
}

export interface GetFileListMessage {
  action: 'getFileList';
  id: TorrentId;
}

export interface GetFileStatesMessage {
  action: 'getFileStates';
  id: TorrentId;
}

export interface GetPeersMessage {
  action: 'getPeers';
  id: TorrentId;
}

// Speed settings
type SpeedEnabledAction =
  | 'setDownloadSpeedLimitEnabled'
  | 'setUploadSpeedLimitEnabled'
  | 'setAltSpeedEnabled'
  | 'setBlocklistEnabled'
  | 'setSeedRatioLimited'
  | 'setIdleSeedingLimitEnabled'
  | 'setPeerPortRandomOnStart'
  | 'setPortForwardingEnabled'
  | 'setDhtEnabled'
  | 'setPexEnabled'
  | 'setLpdEnabled'
  | 'setUtpEnabled'
  | 'setIncompleteDirEnabled'
  | 'setRenamePartialFiles'
  | 'setDownloadQueueEnabled'
  | 'setSeedQueueEnabled'
  | 'setQueueStalledEnabled'
  | 'setSequentialDownloadDefault'
  | 'setStartAddedTorrents'
  | 'setTrashOriginalTorrentFiles'
  | 'setAltSpeedTimeEnabled'
  | 'setScriptTorrentDoneEnabled'
  | 'setScriptTorrentAddedEnabled'
  | 'setScriptTorrentDoneSeedingEnabled';

export interface SpeedEnabledMessage {
  action: SpeedEnabledAction;
  enabled: boolean;
}

type SpeedValueAction =
  | 'setDownloadSpeedLimit'
  | 'setUploadSpeedLimit'
  | 'setAltUploadSpeedLimit'
  | 'setAltDownloadSpeedLimit';

export interface SpeedValueMessage {
  action: SpeedValueAction;
  speed: number;
}

type SessionNumberAction =
  | 'setPeerLimitGlobal'
  | 'setPeerLimitPerTorrent'
  | 'setSeedRatioLimit'
  | 'setIdleSeedingLimit'
  | 'setPeerPort'
  | 'setDownloadQueueSize'
  | 'setSeedQueueSize'
  | 'setQueueStalledMinutes'
  | 'setAltSpeedTimeBegin'
  | 'setAltSpeedTimeEnd'
  | 'setAltSpeedTimeDay';

export interface SessionNumberMessage {
  action: SessionNumberAction;
  value: number;
}

/** The protocols in order of preference, joined by commas: 'utp,tcp' */
export interface PreferredTransportsMessage {
  action: 'setPreferredTransports';
  value: string;
}

export interface EncryptionMessage {
  action: 'setEncryption';
  mode: string;
}

// Session operations
export interface UpdateSettingsMessage {
  action: 'updateSettings';
}

/** Looks for a Transmission among these, without saving anything */
export interface ProbeServerMessage {
  action: 'probeServer';
  servers: ServerConnection[];
  account?: { login: string; password: string };
}

export interface SendFilesMessage {
  action: 'sendFiles';
  urls: string[];
  // A plain path string — this is what the dialogs actually send; typing it
  // as Folder once hid a bug where the service read `.path` off a string
  directory?: string;
  options?: SendFilesOptions;
}

/** What the add dialog lets the user choose; anything left out is the daemon's default */
export type SendFilesOptions = Pick<
  TorrentAddOptions,
  'paused' | 'bandwidthPriority' | 'labels' | 'sequentialDownload'
>;

export interface GetFreeSpaceMessage {
  action: 'getFreeSpace';
  path: string;
}

// Torrent modifications
export interface RenameMessage {
  action: 'rename';
  ids: TorrentId[];
  path: string;
  name: string;
}

export interface TorrentSetLocationMessage {
  action: 'torrentSetLocation';
  ids: TorrentId[];
  location: string;
}

export interface SetLabelsMessage {
  action: 'setLabels';
  ids: TorrentId[];
  labels: string[];
}

export interface SetBandwidthPriorityMessage {
  action: 'setBandwidthPriority';
  ids: TorrentId[];
  priority: number;
}

// Blocklist operations
export interface BlocklistUrlMessage {
  action: 'setBlocklistUrl';
  url: string;
}

export interface BlocklistUpdateMessage {
  action: 'blocklistUpdate';
}

// Incomplete dir
export interface IncompleteDirMessage {
  action: 'setIncompleteDir';
  dir: string;
}

/**
 * Per-torrent bandwidth overrides, applied together rather than one field at a
 * time: enabling a limit and setting its value are one edit.
 */
export interface TorrentLimitsMessage {
  action: 'setTorrentLimits';
  ids: TorrentId[];
  limits: {
    honorsSessionLimits: boolean;
    downloadLimited: boolean;
    downloadLimit: number;
    uploadLimited: boolean;
    uploadLimit: number;
    peerLimit: number;
  };
}

/**
 * The daemon's default tracker list: one announce URL per line, blank lines
 * separating tiers. Sent whole rather than as a list, because that is the
 * shape Transmission stores and echoes back.
 */
export interface DefaultTrackersMessage {
  action: 'setDefaultTrackers';
  trackers: string;
}

// Script on completion
export interface ScriptTorrentDoneFilenameMessage {
  action: 'setScriptTorrentDoneFilename';
  filename: string;
}

// Script on torrent added (v4.0.0+)
export interface ScriptTorrentAddedFilenameMessage {
  action: 'setScriptTorrentAddedFilename';
  filename: string;
}

// Script on seeding complete (v4.0.0+)
export interface ScriptTorrentDoneSeedingFilenameMessage {
  action: 'setScriptTorrentDoneSeedingFilename';
  filename: string;
}

// Port test (ipProtocol needs Transmission 4.1+, ignored on older daemons)
export interface PortTestMessage {
  action: 'portTest';
  ipProtocol?: 'ipv4' | 'ipv6';
}

// Torrent details (on-demand)
export interface GetTorrentDetailsMessage {
  action: 'getTorrentDetails';
  id: TorrentId;
}

// Tracker list
export interface SetTrackerListMessage {
  action: 'setTrackerList';
  ids: TorrentId[];
  trackerList: string;
}

// Bandwidth groups (v4.0.0+, rpc 17). Unlike the session settings these are
// their own RPC methods (group-get / group-set) with a list-shaped result, so
// they carry their own message types rather than joining the generic setters.
export interface GetSeedTimeTrackersMessage {
  action: 'getSeedTimeTrackers';
}

/** How many torrents a seed time rule would stop at once if saved */
export interface PreviewSeedTimeRuleMessage {
  action: 'previewSeedTimeRule';
  rule: SeedTimeRule;
}

export interface GetGroupsMessage {
  action: 'getGroups';
  /** Omitted means every group the daemon knows */
  names?: string[];
}

export interface SetSessionGroupMessage {
  action: 'setSessionGroup';
  name: string;
  options: {
    honorsSessionLimits?: boolean;
    speedLimitDown?: number;
    speedLimitDownEnabled?: boolean;
    speedLimitUp?: number;
    speedLimitUpEnabled?: boolean;
  };
}

export interface SetTorrentGroupMessage {
  action: 'setTorrentGroup';
  ids: TorrentId[];
  /** The empty string removes the torrent from its group */
  group: string;
}

// Sequential download (v4.1.0+, rpc 18)
export interface SetSequentialDownloadMessage {
  action: 'setSequentialDownload';
  ids: TorrentId[];
  enabled: boolean;
}

// Per-torrent seed limits
export interface SetSeedLimitsMessage {
  action: 'setSeedLimits';
  ids: TorrentId[];
  seedRatioMode: number;
  seedRatioLimit: number;
  seedIdleMode: number;
  seedIdleLimit: number;
}
