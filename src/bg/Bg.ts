import getLogger from '../tools/getLogger';
import Daemon, { ALARM_NAME } from './Daemon';
import ContextMenu from './ContextMenu';
import type { IBgStore } from '../stores/BgStore';
import BgStore from '../stores/BgStore';
import { autorun } from 'mobx';
import TransmissionClient from './TransmissionClient';
import probeServer from './probeServer';
import updateWebUiAuthRule from './webUiAuthRule';
import MobxPatchLine from '../tools/MobxPatchLine';
import { serializeError } from 'serialize-error';
import stripBidiControls from '../tools/stripBidiControls';
import { formatBytes } from '../tools/format';
import type { DiskSpaceWarning } from './DiskSpaceService';
import type { BgMessage } from '../types';
import { getSnapshot } from 'mobx-state-tree';
import { FIRST_LIST_WAIT_MS } from '../constants';
import {
  describeSetting,
  type DispatchableSetting,
  type SettingAction,
} from '../protocol/settings';
import { getLanguage, getMessage, loadLanguage } from '../tools/i18n';
import { badgeColorOf } from '../tools/badgeColor';

const logger = getLogger('background');

const notificationIcons = {
  complete: chrome.runtime.getURL('assets/img/notification_done.png'),
  add: chrome.runtime.getURL('assets/img/notification_add.png'),
  error: chrome.runtime.getURL('assets/img/notification_error.png'),
};

interface TorrentInfo {
  id: number;
  name: string;
  stateText?: string;
}

type SettingMessage = Extract<BgMessage, { action: SettingAction }>;

const isSettingMessage = (message: BgMessage): message is SettingMessage =>
  describeSetting(message.action) !== undefined;

class Bg {
  bgStore: IBgStore;
  bgStorePathLine: MobxPatchLine;
  client: TransmissionClient | null;
  daemon: Daemon | null;
  contextMenu: ContextMenu | null;
  initPromise: Promise<void> | null;
  /**
   * Settles once the current client's first torrent list has been applied, or
   * has failed. Until then the store holds an EMPTY list that says nothing
   * about the daemon.
   *
   * A page that outlives the service worker (a full-page view left in a
   * background tab for more than ~30s) comes back holding a cursor from the
   * previous worker, so it is answered with a snapshot — and the snapshot used
   * to be taken at once, from that empty store. The page's selection was
   * cleared, its file panel and its properties dialog closed with whatever was
   * being edited in them, and the list blinked before filling again.
   */
  firstListSettled: Promise<void> = Promise.resolve();

  constructor() {
    this.bgStore = BgStore.create();
    // Cast to Record for MobxPatchLine compatibility with MST types
    this.bgStorePathLine = new MobxPatchLine(this.bgStore as unknown as Record<string, unknown>, [
      'client',
    ]);
    this.client = null;
    this.daemon = null;
    this.contextMenu = null;

    this.initPromise = null;

    this.init().catch((err) => {
      logger.error('init error', err);
    });
  }

  init(): Promise<void> {
    chrome.runtime.onMessage.addListener(this.handleMessage);
    // chrome.alarms listener must be registered synchronously at SW startup
    chrome.alarms.onAlarm.addListener(this.handleAlarm);
    // Clicking a notification used to do nothing at all
    chrome.notifications.onClicked.addListener(this.handleNotificationClick);
    // Nothing else wakes the worker when the browser starts. Alarms are not
    // guaranteed to survive a browser restart, and without this the background
    // poll (badge, completion notifications) waited for the popup to be opened.
    // The listener is empty on purpose: waking the worker runs init(), whose
    // daemon autorun recreates the alarm.
    chrome.runtime.onStartup.addListener(() => {});
    chrome.runtime.onInstalled.addListener(watchOpenTabs);
    this.daemon = new Daemon(this);
    this.contextMenu = new ContextMenu(this);

    return (this.initPromise = this.bgStore.fetchConfig().then(async () => {
      // Before the menus and notifications that are worded in it
      const language = this.bgStore.config?.language;
      if (language) await loadLanguage(language);

      const autorunLogger = getLogger('autorun');

      autorun(() => {
        autorunLogger.info('daemon');
        this.daemon?.start();
      });

      autorun(() => {
        autorunLogger.info('client');
        const config = this.bgStore.config;
        if (!config) return;

        const dep = [
          config.ssl,
          config.port,
          config.hostname,
          config.pathname,
          config.authenticationRequired,
        ];

        if (dep.length) {
          this.client?.destroy();
          this.bgStore.flushClient();
          this.client = new TransmissionClient(this);
          // Before the first connection there is no one to ask
          if (!config.hostname) {
            this.firstListSettled = Promise.resolve();
            return;
          }
          // session-get first so the daemon's rpc-version is known before the
          // first torrent-get; still poll torrents if session-get fails
          this.firstListSettled = this.client
            .updateSettings()
            .catch((err) => {
              autorunLogger.error('client', 'updateSettings error', err);
            })
            .then(() => this.client?.updateTorrents())
            .catch((err) => {
              autorunLogger.error('client', 'updateTorrents error', err);
            })
            .then(() => undefined);
        }
      });

      autorun(() => {
        autorunLogger.info('webUiAuthRule');
        const config = this.bgStore.config;
        if (!config) return;

        updateWebUiAuthRule({
          ssl: config.ssl,
          hostname: config.hostname,
          port: config.port,
          pathname: config.pathname,
          webPathname: config.webPathname,
          authenticationRequired: config.authenticationRequired,
          login: config.login,
          password: config.password,
        }).catch((err) => {
          autorunLogger.error('webUiAuthRule', 'update error', err);
        });
      });

      autorun(() => {
        autorunLogger.info('badge');
        const config = this.bgStore.config;
        if (!config) return;

        if (config.showActiveCountBadge) {
          // The option is labelled "number of DOWNLOADING torrents": not
          // "running" (would never clear while seeding) and not merely
          // "unfinished" (would never clear while a paused torrent sits at 40%)
          const count = this.bgStore.client.downloadingCount;
          if (count > 0) {
            setBadgeText('' + count);
          } else {
            setBadgeText('');
          }
        } else {
          setBadgeText('');
        }
      });

      autorun(() => {
        autorunLogger.info('badgeColor');
        const config = this.bgStore.config;
        if (!config) return;

        setBadgeBackgroundColor(config.badgeColor);
      });

      autorun(() => {
        autorunLogger.info('language');
        void loadLanguage(this.bgStore.config?.language ?? '');
      });

      autorun(() => {
        autorunLogger.info('contextMenu');
        const config = this.bgStore.config;
        if (!config) return;

        const dep = [
          config.folders.length,
          config.treeViewContextMenu,
          config.putDefaultPathInContextMenu,
          getLanguage(),
        ];

        if (dep.length) {
          this.contextMenu?.create().catch((err) => {
            autorunLogger.error('contextMenu', 'create error', err);
          });
        }
      });
    }));
  }

  whenReady(): Promise<void> {
    return this.initPromise ?? Promise.resolve();
  }

  private requireClient(): TransmissionClient {
    if (!this.client) {
      throw new Error('Client not initialized');
    }
    return this.client;
  }

  handleMessage = (
    message: BgMessage,
    sender: chrome.runtime.MessageSender,
    response: (result: unknown) => void
  ): boolean | void => {
    // Only this extension's own pages may drive the dispatcher. It answers
    // 'getConfigStore' with the daemon password and serves every destructive
    // action, while our content script lives in arbitrary web pages — so the
    // boundary is asserted here rather than left to depend on that script
    // never growing a page-facing bridge.
    // Note the check is on the URL, not on sender.tab: the options page and the
    // full-page view legitimately run IN a tab (options_ui.open_in_tab), while
    // a content script reports the web page's own URL.
    const ownOrigin = chrome.runtime.getURL('');
    // sender.url is required, not merely checked when present: a sender that
    // reports our extension id but no url would otherwise walk straight past
    // the boundary and read the daemon password.
    if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(ownOrigin)) {
      logger.warn('Rejected a message from outside the extension', sender.id, sender.url);
      return;
    }

    // Every uniform session setting is served from the descriptor table
    // instead of a case label of its own. The table's keys are literal types,
    // so what reaches the switch below is still an exhaustive union minus
    // these — a new setting that is added to the table but forgotten in the
    // message types fails to compile, and one added to the message types but
    // forgotten in the table falls through to the exhaustiveness check.
    if (isSettingMessage(message)) {
      const action = message.action;
      // Defined: the guard above is exactly `describeSetting(action) !== undefined`
      const setting = describeSetting(action) as DispatchableSetting;
      const value = (message as unknown as Record<string, boolean | number | string>)[setting.arg];
      return this.respond(
        this.whenReady().then(() => this.requireClient().applySetting(action, value)),
        response
      );
    }

    // No initialiser: every case below assigns, the default one included
    let promise: Promise<unknown>;

    // Type narrowing happens automatically in each case block
    switch (message.action) {
      case 'getBgStoreDelta': {
        promise = this.whenReady().then(() => {
          const getDelta = () => this.bgStorePathLine.getDelta(message.id, message.patchId);
          // Only a page that already shows a list waits: one opening for the
          // first time sends no id, has nothing to lose, and should not sit on
          // a spinner while a slow daemon answers. The wait is bounded, and a
          // failed first list ends it at once — with the daemon gone, an empty
          // list is the truth.
          const outlivedWorker =
            typeof message.id === 'number' && message.id !== this.bgStorePathLine.id;
          if (!outlivedWorker) return getDelta();
          let timer: ReturnType<typeof setTimeout>;
          const waitedEnough = new Promise<void>((resolve) => {
            timer = setTimeout(resolve, FIRST_LIST_WAIT_MS);
          });
          return Promise.race([this.firstListSettled, waitedEnough])
            .finally(() => clearTimeout(timer))
            .then(getDelta);
        });
        break;
      }
      case 'getConfigStore': {
        promise = this.whenReady().then(() => {
          const config = this.bgStore.config;
          return config ? getSnapshot(config) : null;
        });
        break;
      }
      case 'updateTorrentList': {
        promise = this.whenReady().then(() => {
          return this.requireClient().updateTorrents(message.force);
        });
        // The page reads the changes from the store. The raw answer, megabytes on
        // a long list, was copied to it for nothing
        promise = promise.then(() => undefined);
        break;
      }
      case 'start':
      case 'forcestart':
      case 'stop':
      case 'recheck':
      case 'removetorrent':
      case 'removedatatorrent':
      case 'reannounce':
      case 'queueTop':
      case 'queueUp':
      case 'queueDown':
      case 'queueBottom': {
        const action = message.action;
        promise = this.whenReady().then(() => this.requireClient()[action](message.ids));
        break;
      }
      case 'setPriority': {
        promise = this.whenReady().then(() =>
          this.requireClient().setPriority(message.id, message.level, message.fileIdxs)
        );
        break;
      }
      case 'setWanted': {
        promise = this.whenReady().then(() =>
          this.requireClient().setWanted(message.id, message.wanted, message.fileIdxs)
        );
        break;
      }
      case 'getFileList': {
        promise = this.whenReady().then(() => this.requireClient().getFileList(message.id));
        break;
      }
      case 'getFileStates': {
        promise = this.whenReady().then(() => this.requireClient().getFileStates(message.id));
        break;
      }
      case 'getPeers': {
        promise = this.whenReady().then(() => this.requireClient().getPeers(message.id));
        break;
      }
      case 'updateSettings': {
        // The options page sends this right after writing new connection
        // settings to validate them; the async storage.onChanged listener may
        // not have rebuilt the client yet. Re-reading the config here makes
        // the rebuild happen before the check, so the NEW server is validated.
        promise = this.whenReady()
          .then(() => this.bgStore.fetchConfig())
          .then(() => this.requireClient().updateSettings());
        break;
      }
      case 'probeServer': {
        // Not the client: it belongs to the saved settings, and there are none yet
        promise = probeServer(message.servers ?? [], message.account);
        break;
      }
      case 'sendFiles': {
        promise = this.whenReady().then(() => {
          return this.requireClient().sendFiles(message.urls, message.directory, message.options);
        });
        break;
      }
      case 'getFreeSpace': {
        promise = this.whenReady().then(() => {
          return this.requireClient().getFreeSpace(message.path);
        });
        break;
      }
      case 'rename': {
        promise = this.whenReady().then(() =>
          this.requireClient().rename(message.ids, message.path, message.name)
        );
        break;
      }
      case 'torrentSetLocation': {
        promise = this.whenReady().then(() =>
          this.requireClient().torrentSetLocation(message.ids, message.location)
        );
        break;
      }
      case 'setLabels': {
        promise = this.whenReady().then(() =>
          this.requireClient().setLabels(message.ids, message.labels)
        );
        break;
      }
      case 'setBandwidthPriority': {
        promise = this.whenReady().then(() =>
          this.requireClient().setBandwidthPriority(message.ids, message.priority)
        );
        break;
      }
      case 'blocklistUpdate': {
        promise = this.whenReady().then(() => this.requireClient().blocklistUpdate());
        break;
      }
      case 'portTest': {
        promise = this.whenReady().then(() => this.requireClient().portTest(message.ipProtocol));
        break;
      }
      case 'setSequentialDownload': {
        promise = this.whenReady().then(() =>
          this.requireClient().setSequentialDownload(message.ids, message.enabled)
        );
        break;
      }
      case 'getTorrentDetails': {
        promise = this.whenReady().then(() => this.requireClient().getTorrentDetails(message.id));
        break;
      }
      case 'setTrackerList': {
        promise = this.whenReady().then(() =>
          this.requireClient().setTrackerList(message.ids, message.trackerList)
        );
        break;
      }
      case 'getGroups': {
        promise = this.whenReady().then(() => this.requireClient().getGroups(message.names));
        break;
      }
      case 'setSessionGroup': {
        promise = this.whenReady().then(() =>
          this.requireClient().setSessionGroup(message.name, message.options)
        );
        break;
      }
      case 'setTorrentGroup': {
        promise = this.whenReady().then(() =>
          this.requireClient().setTorrentGroup(message.ids, message.group)
        );
        break;
      }
      case 'setTorrentLimits': {
        promise = this.whenReady().then(() =>
          this.requireClient().setTorrentLimits(message.ids, message.limits)
        );
        break;
      }
      case 'setSeedLimits': {
        promise = this.whenReady().then(() =>
          this.requireClient().setSeedLimits(
            message.ids,
            message.seedRatioMode,
            message.seedRatioLimit,
            message.seedIdleMode,
            message.seedIdleLimit
          )
        );
        break;
      }
      case 'getSeedTimeTrackers': {
        promise = this.whenReady().then(() => this.requireClient().getSeedTimeTrackers());
        break;
      }
      case 'previewSeedTimeRule': {
        promise = this.whenReady().then(() =>
          this.requireClient().previewSeedTimeRule(message.rule)
        );
        break;
      }
      default: {
        // Exhaustive check - TypeScript will error if a case is missing
        const _exhaustiveCheck: never = message;
        promise = Promise.reject(
          new Error(`Unknown request: ${(_exhaustiveCheck as BgMessage).action}`)
        );
      }
    }

    return this.respond(promise, response);
  };

  /** Answer one message once the promise settles, and keep the port open */
  private respond(promise: Promise<unknown>, response: (result: unknown) => void): boolean {
    promise
      .then(
        (result) => {
          response({ result });
        },
        (err) => {
          response({ error: serializeError(err) });
        }
      )
      .catch((err) => {
        logger.error('Send response error', err);
      });
    return true;
  }

  handleNotificationClick = (notificationId: string) => {
    chrome.notifications.clear(notificationId);
    // The popup can't be opened programmatically on every browser, so fall
    // back to the extension page in a tab
    const openPage = () => chrome.tabs.create({ url: '/index.html' });
    const action = chrome.action as Partial<Pick<typeof chrome.action, 'openPopup'>>;
    if (typeof action.openPopup !== 'function') {
      openPage();
      return;
    }
    // Callback form, not Promise.resolve(openPopup()).catch(): Firefox's
    // chrome.* returns undefined, so the refusal arrived through lastError and
    // the fallback never ran — clicking a notification did nothing there
    try {
      action.openPopup(() => {
        if (chrome.runtime.lastError) openPage();
      });
    } catch {
      openPage();
    }
  };

  handleAlarm = (alarm: chrome.alarms.Alarm) => {
    if (alarm.name !== ALARM_NAME) return;
    this.whenReady()
      .then(() => {
        if (this.daemon?.isActive && this.bgStore.config?.hostname) {
          this.daemon.handleFire();
        }
      })
      .catch((err) => {
        logger.error('handleAlarm error', err);
      });
  };

  torrentAddedNotify(torrent: TorrentInfo): void {
    const icon = notificationIcons.add;
    const statusText = getMessage('torrentAdded');
    // This is the toast shown at the moment of the add, so it is the one a
    // spoofed name is aimed at — see torrentCompleteNotify
    showNotification('added-' + torrent.id, icon, stripBidiControls(torrent.name), statusText);
  }

  torrentIsExistsNotify(torrent: TorrentInfo): void {
    const icon = notificationIcons.error;
    const title = getMessage('torrentFileIsExists');
    showNotification('exists-' + torrent.id, icon, stripBidiControls(torrent.name), title);
  }

  torrentCompleteNotify(torrent: TorrentInfo): void {
    const icon = notificationIcons.complete;
    const statusText = getMessage('OV_COL_STATUS') + ': ' + torrent.stateText;
    // OS notifications render the raw title: a bidi override in the torrent
    // name spoofs the displayed extension right on the user's desktop
    showNotification('complete-' + torrent.id, icon, stripBidiControls(torrent.name), statusText);
  }

  seedTimeLimitNotify(names: string[]): void {
    const icon = notificationIcons.complete;
    const title = getMessage('seedTimeLimitReached');
    const list = names.map((name) => stripBidiControls(name));
    const shown = list.slice(0, 3).join('\n');
    const message =
      list.length > 3 ? `${shown}\n${getMessage('andMore', String(list.length - 3))}` : shown;
    showNotification('seedtime-' + Date.now(), icon, title, message);
  }

  diskSpaceNotify({ level, path, available, percent }: DiskSpaceWarning): void {
    const title = getMessage(level === 'critical' ? 'diskSpaceCritical' : 'diskSpaceLow');
    const left = `${getMessage('freeSpace')}: ${formatBytes(available)} (${percent.toFixed(1)}%)`;
    // An id per level: reusing one would update the old notification in silence
    showNotification(
      'disk-' + level,
      notificationIcons.error,
      title,
      `${left}\n${stripBidiControls(path)}`
    );
  }

  torrentErrorNotify(message: string): void {
    const icon = notificationIcons.error;
    const title = getMessage('OV_FL_ERROR');
    showNotification('error-' + Date.now(), icon, title, message);
  }
}

/**
 * Chrome runs a content script in the pages opened after an install or an
 * update, not in those already there: the menu entry would not know which
 * button was right-clicked in them until a reload.
 */
function watchOpenTabs(): void {
  chrome.tabs.query({ url: '*://*/*', discarded: false }, (tabs) => {
    void chrome.runtime.lastError;
    for (const { id } of tabs ?? []) {
      if (id === undefined) continue;
      chrome.scripting.executeScript(
        { target: { tabId: id, allFrames: true }, files: ['ctxTarget.js'] },
        // Some pages refuse scripts, the extension stores among them
        () => void chrome.runtime.lastError
      );
    }
  });
}

let lastBadgeText: string | null = null;
function setBadgeText(text: string): void {
  if (text === lastBadgeText) return;
  lastBadgeText = text;
  chrome.action.setBadgeText({ text: text });
}

function showNotification(id: string, iconUrl: string, title = '', message = ''): void {
  chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: iconUrl,
    title: title,
    message: message,
  });
}

let lastBadgeColor: string | null = null;
function setBadgeBackgroundColor(color: string): void {
  if (color === lastBadgeColor) return;
  lastBadgeColor = color;
  chrome.action.setBadgeBackgroundColor({ color: badgeColorOf(color) });
}

declare const self: Window & { bg: Bg };

const bg = (self.bg = new Bg());

export default bg;
