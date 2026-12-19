import React, { type ReactNode } from 'react';
import type SettingsDraft from './SettingsDraft';
import type { KeysOf, NumberKey, SettingKey } from './settingKeys';
import type { IconName } from './icons';
import BackupPanels from './BackupPanels';
import DiagnosticPanel from './DiagnosticPanel';
import {
  AddressField,
  ChoiceField,
  ColorField,
  DaysField,
  NumberField,
  PasswordField,
  ScheduleField,
  SwitchField,
  TextField,
} from './fields';
import { FoldersEditor, GroupsEditor, SeedRulesEditor, TrackersEditor } from './listEditors';
import { BlocklistField, PeerPortField } from './serverActions';
import { getMessage } from '../../../tools/i18n';

/**
 * What the settings page holds, as data: the pages, the panels on each and the
 * settings in each panel. The menu counts changes and the search finds settings
 * by reading this, so a setting added here is covered by both.
 *
 * Labels, titles and hints are i18n keys.
 */

export interface RowDef {
  label: string;
  hint?: string;
  keys: SettingKey[];
  control: ReactNode;
  /** Off screen for now, because the switch above is off; still counted */
  hidden?: boolean;
  /** Depends on the row above, and is joined to it */
  dependent?: boolean;
  /** The control is a group of inputs, which names itself from the label */
  grouped?: boolean;
  /** Sits under the row, across the whole panel */
  warning?: string;
}

export interface PanelDef {
  title: string;
  hint?: string;
  icon: IconName;
  rows?: RowDef[];
  /** For a panel that is not a list of settings, with the keys it edits */
  body?: ReactNode;
  keys?: SettingKey[];
}

export interface SectionDef {
  path: string;
  group: 'navExtension' | 'optServer' | 'navTools';
  title: string;
  /** Needs the settings of the server, so nothing to show while it is away */
  daemon?: boolean;
  panels?: (draft: SettingsDraft) => PanelDef[];
  /** A tool rather than settings: `keywords` are the i18n keys search reads */
  content?: { node: ReactNode; keywords: string[] };
}

const msg = (key: string): string => getMessage(key);

const toggle = (name: KeysOf<boolean>, label: string, hint: string, warning?: string): RowDef => ({
  label,
  hint,
  keys: [name],
  control: <SwitchField name={name} />,
  warning,
});

/** A switch and the value it puts to use, which only shows while it is on */
const toggleWith = (
  draft: SettingsDraft,
  name: KeysOf<boolean>,
  valueKey: SettingKey,
  hint: string,
  field: ReactNode
): RowDef => ({
  label: name,
  hint,
  keys: [name, valueKey],
  control: (
    <>
      <SwitchField name={name} />
      {draft.value(name) && field}
    </>
  ),
});

const limit = (
  draft: SettingsDraft,
  name: KeysOf<boolean>,
  valueKey: NumberKey,
  hint: string,
  unit?: string
): RowDef =>
  toggleWith(
    draft,
    name,
    valueKey,
    hint,
    <NumberField name={valueKey} label={msg(valueKey)} unit={unit} />
  );

const number = (name: NumberKey, label: string, hint: string, unit?: string): RowDef => ({
  label,
  hint,
  keys: [name],
  control: <NumberField name={name} unit={unit} />,
});

/** Transmission 4.1 (rpc 18) orders both protocols; before it, uTP is on or off */
const transports = (draft: SettingsDraft): RowDef =>
  draft.settings?.features.preferredTransports
    ? {
        label: 'preferredTransports',
        hint: 'preferredTransportsHint',
        keys: ['preferredTransports'],
        grouped: true,
        control: (
          <ChoiceField
            name="preferredTransports"
            options={[
              { value: 'utp,tcp', label: 'transportUtpFirst' },
              { value: 'tcp,utp', label: 'transportTcpFirst' },
              { value: 'utp', label: 'transportUtpOnly' },
              { value: 'tcp', label: 'transportTcpOnly' },
            ]}
          />
        ),
      }
    : toggle('utpEnabled', 'utpEnabled', 'utpHint');

type ScriptEvent = 'scriptTorrentAdded' | 'scriptTorrentDone' | 'scriptTorrentDoneSeeding';

const script = (draft: SettingsDraft, event: ScriptEvent): RowDef =>
  toggleWith(
    draft,
    `${event}Enabled`,
    `${event}Filename`,
    'scriptHint',
    <TextField
      name={`${event}Filename`}
      label={msg(`${event}Filename`)}
      placeholder="/path/script.sh"
    />
  );

export const SECTIONS: SectionDef[] = [
  {
    path: '/',
    group: 'navExtension',
    title: 'navConnection',
    panels: (draft) => {
      const auth = draft.value('authenticationRequired');
      return [
        {
          title: 'optServer',
          icon: 'server',
          rows: [
            {
              label: 'addressAndPort',
              hint: 'addressHint',
              keys: ['hostname', 'port'],
              control: <AddressField />,
              grouped: true,
            },
            toggle(
              'ssl',
              'useSSL',
              'sslHint',
              auth && !draft.value('ssl') ? 'warningBasicAuthNoSsl' : undefined
            ),
          ],
        },
        {
          title: 'panelAccount',
          icon: 'lock',
          rows: [
            toggle('authenticationRequired', 'requireAuthentication', 'authHint'),
            {
              label: 'DLG_SETTINGS_4_CONN_16',
              keys: ['login'],
              control: <TextField name="login" />,
              dependent: true,
              hidden: !auth,
            },
            {
              label: 'DLG_SETTINGS_4_CONN_18',
              keys: ['password'],
              // The name of a field, not a password
              // nosemgrep
              control: <PasswordField name="password" />,
              dependent: true,
              hidden: !auth,
            },
          ],
        },
        {
          title: 'panelPaths',
          icon: 'slash',
          rows: [
            {
              label: 'rpcPath',
              hint: 'rpcPathHint',
              keys: ['pathname'],
              control: <TextField name="pathname" />,
            },
            {
              label: 'guiPath',
              hint: 'webPathHint',
              keys: ['webPathname'],
              control: <TextField name="webPathname" />,
            },
          ],
        },
      ];
    },
  },
  {
    path: '/main',
    group: 'navExtension',
    title: 'navDisplay',
    panels: () => [
      {
        title: 'panelWindow',
        icon: 'sun',
        rows: [
          {
            label: 'layout',
            hint: 'layoutHint',
            keys: ['layout'],
            grouped: true,
            control: (
              <ChoiceField
                name="layout"
                options={[
                  { value: 'classic', label: 'layoutClassic' },
                  { value: 'modern', label: 'layoutModern' },
                ]}
              />
            ),
          },
          {
            label: 'theme',
            hint: 'themeHint',
            keys: ['theme'],
            grouped: true,
            control: (
              <ChoiceField
                name="theme"
                options={[
                  { value: 'system', label: 'themeSystem' },
                  { value: 'light', label: 'themeLight' },
                  { value: 'dark', label: 'themeDark' },
                ]}
              />
            ),
          },
          toggle('showSpeedGraph', 'showSpeedGraph', 'speedGraphHint'),
          toggle('showFreeSpace', 'showFreeSpace', 'freeSpaceHint'),
        ],
      },
      {
        title: 'panelTorrentList',
        icon: 'check',
        rows: [
          toggle('hideSeedingTorrents', 'hideSeedStatusItem', 'hideSeedingHint'),
          toggle('hideFinishedTorrents', 'hideFinishStatusItem', 'hideFinishedHint'),
          number('uiUpdateInterval', 'popupUpdateInterval', 'uiIntervalHint', msg('seconds')),
        ],
      },
    ],
  },
  {
    path: '/notify',
    group: 'navExtension',
    title: 'navNotifications',
    panels: (draft) => [
      {
        title: 'panelBackground',
        icon: 'bell',
        rows: [
          toggle(
            'showDownloadCompleteNotifications',
            'showNotificationOnDownloadComplete',
            'notifyDoneHint'
          ),
          number(
            'backgroundUpdateInterval',
            'backgroundUpdateInterval',
            'bgIntervalHint',
            msg('minutes')
          ),
        ],
      },
      {
        title: 'diskSpace',
        hint: 'diskSpaceHint',
        icon: 'disk',
        rows: [
          number('diskLowPercent', 'diskSpaceLow', 'diskLowHint', '%'),
          number('diskCriticalPercent', 'diskSpaceCritical', 'diskCriticalHint', '%'),
          toggle('diskSpaceNotification', 'diskSpaceNotification', 'diskSpaceNotificationHint'),
        ],
      },
      {
        title: 'panelIcon',
        icon: 'badge',
        rows: [
          toggle('showActiveCountBadge', 'displayActiveTorrentCountIcon', 'badgeHint'),
          {
            label: 'badgeColor',
            keys: ['badgeColor'],
            control: <ColorField />,
            dependent: true,
            hidden: !draft.value('showActiveCountBadge'),
          },
        ],
      },
    ],
  },
  {
    path: '/ctx',
    group: 'navExtension',
    title: 'optCtx',
    panels: () => [
      {
        title: 'dirList',
        hint: 'dirListHint',
        icon: 'folder',
        keys: ['folders'],
        body: <FoldersEditor />,
      },
      {
        title: 'options',
        icon: 'cursor',
        rows: [
          toggle('treeViewContextMenu', 'treeViewContextMenu', 'treeViewHint'),
          toggle(
            'putDefaultPathInContextMenu',
            'showDefaultFolderContextMenuItem',
            'defaultFolderHint'
          ),
          toggle(
            'selectDownloadCategoryAfterPutTorrentFromContextMenu',
            'selectDownloadCategoryOnAddItemFromContextMenu',
            'openDownloadsHint'
          ),
        ],
      },
    ],
  },
  {
    path: '/downloads',
    group: 'optServer',
    title: 'navDownloads',
    daemon: true,
    panels: (draft) => {
      const panels: PanelDef[] = [
        {
          title: 'panelAdding',
          icon: 'play',
          rows: [
            toggle('startAddedTorrents', 'startAddedTorrents', 'startAddedHint'),
            // Needs Transmission 4.1+ (rpc 18)
            ...(draft.settings?.features.sequentialDownload
              ? [
                  toggle(
                    'sequentialDownloadDefault',
                    'sequentialDownload',
                    'sequentialDownloadHint'
                  ),
                ]
              : []),
            toggle('trashOriginalTorrentFiles', 'trashOriginalTorrentFiles', 'trashHint'),
          ],
        },
        {
          title: 'incompleteDirSettings',
          icon: 'file',
          rows: [
            toggleWith(
              draft,
              'incompleteDirEnabled',
              'incompleteDir',
              'incompleteHint',
              <TextField name="incompleteDir" label={msg('incompleteDir')} />
            ),
            toggle('renamePartialFiles', 'renamePartialFiles', 'partHint'),
          ],
        },
        {
          title: 'queueSettings',
          icon: 'stack',
          rows: [
            limit(draft, 'downloadQueueEnabled', 'downloadQueueSize', 'downloadQueueHint'),
            limit(draft, 'seedQueueEnabled', 'seedQueueSize', 'seedQueueHint'),
            limit(
              draft,
              'queueStalledEnabled',
              'queueStalledMinutes',
              'stalledHint',
              msg('minutes')
            ),
          ],
        },
      ];
      // default-trackers needs Transmission 4.0+ (rpc 17)
      if (draft.settings?.features.defaultTrackers) {
        panels.push({
          title: 'defaultTrackers',
          hint: 'DT_TRACKER_LIST_HELP',
          icon: 'tag',
          keys: ['defaultTrackers'],
          body: <TrackersEditor />,
        });
      }
      return panels;
    },
  },
  {
    path: '/seeding',
    group: 'optServer',
    title: 'optSeeding',
    panels: (draft) => {
      const panels: PanelDef[] = [];
      // The rules are the extension's own: they stay reachable while the
      // server is away
      if (draft.settings) {
        panels.push({
          title: 'panelLimits',
          icon: 'gauge',
          rows: [
            limit(draft, 'seedRatioLimited', 'seedRatioLimit', 'ratioHint'),
            limit(draft, 'idleSeedingLimitEnabled', 'idleSeedingLimit', 'idleHint', msg('minutes')),
          ],
        });
      }
      panels.push({
        title: 'seedTimeTitle',
        hint: 'seedTimeHint',
        icon: 'clock',
        keys: ['seedTimeLimits'],
        body: <SeedRulesEditor />,
      });
      return panels;
    },
  },
  {
    path: '/network',
    group: 'optServer',
    title: 'networkSettings',
    daemon: true,
    panels: (draft) => [
      {
        title: 'panelPort',
        icon: 'plug',
        rows: [
          {
            label: 'peerPort',
            hint: 'peerPortHint',
            keys: ['peerPort'],
            control: <PeerPortField />,
          },
          toggle('peerPortRandomOnStart', 'peerPortRandomOnStart', 'peerPortRandomHint'),
          toggle('portForwardingEnabled', 'portForwardingEnabled', 'upnpHint'),
          transports(draft),
        ],
      },
      {
        title: 'peerSettings',
        icon: 'peers',
        rows: [
          number('peerLimitGlobal', 'peerLimitGlobal', 'peerGlobalHint'),
          number('peerLimitPerTorrent', 'peerLimitPerTorrent', 'peerTorrentHint'),
          {
            label: 'encryption',
            hint: 'encryptionHint',
            keys: ['encryption'],
            grouped: true,
            control: (
              <ChoiceField
                name="encryption"
                options={[
                  { value: 'required', label: 'encryptionRequired' },
                  { value: 'preferred', label: 'encryptionPreferred' },
                  { value: 'tolerated', label: 'encryptionTolerated' },
                ]}
              />
            ),
          },
        ],
      },
      {
        title: 'panelDiscovery',
        icon: 'node',
        rows: [
          toggle('dhtEnabled', 'dhtEnabled', 'dhtHint'),
          toggle('pexEnabled', 'pexEnabled', 'pexHint'),
          toggle('lpdEnabled', 'lpdEnabled', 'lpdHint'),
        ],
      },
      {
        title: 'blocklist',
        icon: 'ban',
        rows: [
          {
            label: 'blocklistEnable',
            hint: 'blocklistHint',
            keys: ['blocklistEnabled', 'blocklistUrl'],
            control: <BlocklistField />,
          },
        ],
      },
    ],
  },
  {
    path: '/speed',
    group: 'optServer',
    title: 'navSpeed',
    daemon: true,
    panels: (draft) => {
      const off = !draft.value('altSpeedTimeEnabled');
      const panels: PanelDef[] = [
        {
          title: 'altSpeedSchedule',
          icon: 'clock',
          rows: [
            toggle('altSpeedTimeEnabled', 'altSpeedTimeEnabled', 'scheduleHint'),
            {
              label: 'scheduleRange',
              hint: 'scheduleRangeHint',
              keys: ['altSpeedTimeBegin', 'altSpeedTimeEnd'],
              control: <ScheduleField />,
              grouped: true,
              dependent: true,
              hidden: off,
            },
            {
              label: 'altSpeedTimeDays',
              keys: ['altSpeedTimeDay'],
              control: <DaysField />,
              grouped: true,
              dependent: true,
              hidden: off,
            },
          ],
        },
      ];
      if (draft.settings?.features.groups) {
        panels.push({
          title: 'bandwidthGroups',
          hint: 'groupsHint',
          icon: 'stack',
          keys: ['groups'],
          body: <GroupsEditor />,
        });
      }
      return panels;
    },
  },
  {
    path: '/scripts',
    group: 'optServer',
    title: 'scriptSettings',
    daemon: true,
    panels: (draft) => {
      const done = script(draft, 'scriptTorrentDone');
      // The two other events need Transmission 4.0+ (rpc 17)
      const rows = draft.settings?.features.scriptTorrentAdded
        ? [script(draft, 'scriptTorrentAdded'), done, script(draft, 'scriptTorrentDoneSeeding')]
        : [done];
      return [{ title: 'panelRunProgram', icon: 'code', rows }];
    },
  },
  {
    path: '/backup',
    group: 'navTools',
    title: 'backup',
    content: {
      node: <BackupPanels />,
      keywords: ['restore', 'optSaveInCloud', 'optGetFromCloud'],
    },
  },
  {
    path: '/diagnostic',
    group: 'navTools',
    title: 'optDiagnostic',
    content: { node: <DiagnosticPanel />, keywords: ['panelLog'] },
  },
];

export const panelKeys = (panel: PanelDef): SettingKey[] => [
  ...(panel.keys ?? []),
  ...(panel.rows ?? []).flatMap((row) => row.keys),
];

/** Lower case and without accents, so 'reseau' finds 'Réseau' */
const fold = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export interface SearchResult {
  section: SectionDef;
  /** Empty for a section made of its own content */
  panels: PanelDef[];
}

/** Every setting whose name, panel or page matches */
export function searchSections(query: string, draft: SettingsDraft): SearchResult[] {
  const wanted = fold(query.trim());
  const matches = (...keys: string[]): boolean =>
    keys.some((key) => fold(msg(key)).includes(wanted));

  return SECTIONS.flatMap((section): SearchResult[] => {
    if (section.content) {
      return matches(section.title, ...section.content.keywords) ? [{ section, panels: [] }] : [];
    }
    if (section.daemon && !draft.settings) return [];
    const panels = (section.panels?.(draft) ?? []).flatMap((panel): PanelDef[] => {
      if (matches(section.title, panel.title)) return [panel];
      // A hidden row would match and then not show: an empty panel
      const rows = (panel.rows ?? []).filter((row) => !row.hidden && matches(row.label));
      return rows.length ? [{ ...panel, rows }] : [];
    });
    return panels.length ? [{ section, panels }] : [];
  });
}
