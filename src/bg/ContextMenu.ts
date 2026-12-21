import getLogger from '../tools/getLogger';
import downloadFileFromTab from '../tools/downloadFileFromTab';
import downloadFileFromUrl from '../tools/downloadFileFromUrl';
import captureTorrentFromTab from '../tools/captureTorrentFromTab';
import { looksLikeTorrentBuffer } from '../tools/isTorrentData';
import { findTorrentLinksInText, magnetFromUrl } from '../tools/magnet';
import type { PageRequest } from '../tools/pageRequest';
import resolveTorrent, { describeTorrentError, type TorrentSource } from '../tools/resolveTorrent';
import type { IBgForContextMenu, Folder } from '../types';
import { getMessage } from '../tools/i18n';

const promiseLimit = require('promise-limit');

const logger = getLogger('ContextMenu');

// 'page' as well as 'link': modern trackers download through a JavaScript
// button with no <a href> at all, so a link-only entry never showed up there.
// Chrome only applies 'page' when NO more specific context matches, so an
// image-based download button or a right-click over selected text would still
// get no entry — each of those contexts has to be listed by name.
const MENU_CONTEXTS: ['link', 'page', 'image', 'video', 'audio', 'selection'] = [
  'link',
  'page',
  'image',
  'video',
  'audio',
  'selection',
];
const oneThread = promiseLimit(1);

interface MenuItemInfo {
  type: string;
  name?: string;
  index?: number;
  source?: string;
}

interface MenuItem {
  name: string;
  id: string;
  parentId?: string;
}

/** Where the menu was opened */
interface ClickPlace {
  tabId: number;
  frameId?: number;
  pageUrl?: string;
  /** A private window or a container: its cookies are not the background's */
  isolated: boolean;
}

/** A whole page can be selected; past this it was not a list of torrents */
const MAX_SELECTED = 20;

const isSameOrigin = (url: string, other: string): boolean => {
  try {
    return new URL(url).origin === new URL(other).origin;
  } catch {
    return false;
  }
};

/**
 * A link that is really a button: '#', 'javascript:', or what the browser shows
 * in its place ('about:blank#blocked'). Its click does the work.
 */
const leadsNowhere = (url: string, pageUrl?: string): boolean =>
  // A fixed prefix: nothing to backtrack on
  // nosemgrep
  /^(?:javascript|about|blob|data):/i.test(url) ||
  (pageUrl !== undefined && url.split('#')[0] === pageUrl.split('#')[0]);

class ContextMenu {
  bg: IBgForContextMenu;

  constructor(bg: IBgForContextMenu) {
    this.bg = bg;

    this.bindClick();
  }

  get bgStore(): IBgForContextMenu['bgStore'] {
    return this.bg.bgStore;
  }

  bindClick(): void {
    if (!chrome.contextMenus.onClicked.hasListener(this.handleClick)) {
      chrome.contextMenus.onClicked.addListener(this.handleClick);
    }
  }

  onCreateFolder(): void {
    // prompt() doesn't exist in a MV3 service worker (it used to throw on
    // Chrome); open the options page to add a folder instead, on all browsers
    chrome.tabs.create({ url: '/options.html#/ctx' });
  }

  /**
   * Gets the torrent a link, or a request the page was about to make, leads to.
   *
   * The page's own site is asked from the page, which has the right cookies
   * whatever the window. Any other is asked from the background: a page cannot
   * read it, nor send the cookies kept for it.
   */
  private fetchTorrent(request: PageRequest, place: ClickPlace): Promise<TorrentSource> {
    const { tabId, frameId, pageUrl, isolated } = place;

    return resolveTorrent(request, async (target, foundOn) => {
      const fromTab = () => downloadFileFromTab(target, tabId, frameId);
      const fromBackground = () =>
        downloadFileFromUrl(target, {
          pageUrl: foundOn ?? pageUrl,
          credentials: isolated ? 'omit' : 'include',
        });
      const [first, second] =
        isolated || !pageUrl || isSameOrigin(target.url, pageUrl)
          ? [fromTab, fromBackground]
          : [fromBackground, fromTab];
      try {
        return await first();
      } catch (err: unknown) {
        const error = err as { code?: string; message?: string };
        if (['FILE_SIZE_EXCEEDED', 'LINK_IS_NOT_SUPPORTED'].includes(error.code ?? '')) throw err;
        logger.error('fetchTorrent: trying the other way', error.message || String(err));
        // What the site itself answered says more than a refusal to connect
        return second().catch((secondErr: unknown) => {
          throw error.code === 'RESPONSE_IS_NOT_OK' ? err : secondErr;
        });
      }
    });
  }

  private fail(err: unknown): void {
    logger.error('could not get the torrent', err);
    this.bg.torrentErrorNotify(describeTorrentError(err));
  }

  /** An address that needs no click: a magnet, or one found in a selected text */
  async onSendLink(request: PageRequest, place: ClickPlace, directory?: string): Promise<void> {
    // Download phase. The torrent service never sees these failures, so this
    // is the only place that can tell the user a dead link did nothing.
    await this.addFound(() => this.fetchTorrent(request, place), directory);
  }

  /**
   * "Add to Transmission" on something in the page: what was chosen is clicked
   * there, as the user would, and the torrent or magnet that comes out of it is
   * taken before the browser saves or opens it.
   */
  async onCapture(place: ClickPlace, directory?: string, linkUrl?: string): Promise<void> {
    await this.addFound(() => this.clickAndCatch(place, linkUrl), directory);
  }

  /** The address of a link is only read by itself when its click gave nothing */
  private async clickAndCatch(place: ClickPlace, linkUrl?: string): Promise<TorrentSource> {
    let request: PageRequest | undefined;
    let failure: unknown;
    try {
      const found = await captureTorrentFromTab(place.tabId, place.frameId);
      if ('blob' in found) return found;
      request = found.request;
    } catch (err: unknown) {
      if (!linkUrl) throw err;
      logger.error('clickAndCatch: reading the address instead', err);
    }
    if (request) {
      try {
        return await this.fetchTorrent(request, place);
      } catch (err: unknown) {
        if (!linkUrl || request.url === linkUrl) throw err;
        failure = err;
      }
    }
    try {
      return await this.fetchTorrent({ url: linkUrl as string }, place);
    } catch (err: unknown) {
      // What the download itself answered is the one worth reporting
      throw failure ?? err;
    }
  }

  private async addFound(find: () => Promise<TorrentSource>, directory?: string): Promise<void> {
    let data: TorrentSource;
    try {
      data = await find();
    } catch (err: unknown) {
      this.fail(err);
      return;
    }
    await this.addData(data, directory);
  }

  private async onClick(
    info: chrome.contextMenus.OnClickData,
    tab: chrome.tabs.Tab,
    directory?: string
  ): Promise<void> {
    const { linkUrl, frameId, selectionText } = info;
    const pageUrl = info.frameUrl || info.pageUrl;
    const { cookieStoreId } = tab as { cookieStoreId?: string };
    const place: ClickPlace = {
      tabId: tab.id as number,
      frameId,
      pageUrl,
      isolated:
        Boolean(tab.incognito) ||
        (cookieStoreId !== undefined && cookieStoreId !== 'firefox-default'),
    };

    if (linkUrl && magnetFromUrl(linkUrl)) {
      await this.onSendLink({ url: linkUrl }, place, directory);
      return;
    }
    if (linkUrl && !leadsNowhere(linkUrl, pageUrl)) {
      await this.onCapture(place, directory, linkUrl);
      return;
    }
    const selected = linkUrl ? [] : findTorrentLinksInText(selectionText ?? '');
    if (!selected.length) {
      await this.onCapture(place, directory);
      return;
    }
    for (const url of selected.slice(0, MAX_SELECTED)) {
      await this.onSendLink({ url }, place, directory);
    }
  }

  private async addData(data: TorrentSource, directory?: string): Promise<void> {
    // What we fetched must actually be a torrent: right-clicking a torrent's
    // TITLE link (its HTML page) used to post the page to the daemon, which
    // answered "invalid or corrupt torrent file" with no hint why
    if (data.blob) {
      const buffer = await data.blob.arrayBuffer();
      if (!looksLikeTorrentBuffer(buffer)) {
        this.bg.torrentErrorNotify(getMessage('notATorrentFile'));
        return;
      }
    }

    // Add phase: putTorrent's own catch already notifies on failure, so
    // notifying here too would report every failed add twice.
    if (!this.bg.client) {
      this.bg.torrentErrorNotify(getMessage('unexpectedError'));
      return;
    }
    try {
      await this.bg.client.putTorrent(data, directory);
    } catch (err) {
      logger.error('onSendLink: putTorrent error', err);
      return;
    }
    if (this.bgStore.requireConfig().selectDownloadCategoryAfterPutTorrentFromContextMenu) {
      this.bgStore.requireConfig().setSelectedLabel('DL', true);
    }

    // Refresh only — the torrent is already added, so a failure here must not
    // be reported as if the add had failed.
    try {
      await this.bg.client?.updateTorrents();
    } catch (err) {
      logger.error('onSendLink: updateTorrents error', err);
    }
  }

  handleClick = async (
    info: chrome.contextMenus.OnClickData,
    tab?: chrome.tabs.Tab
  ): Promise<void> => {
    const { menuItemId } = info;
    let itemInfo: MenuItemInfo;
    try {
      itemInfo = JSON.parse(menuItemId as string);
    } catch (err) {
      logger.error('Invalid menuItemId JSON', err);
      return;
    }
    try {
      switch (itemInfo.type) {
        case 'action': {
          switch (itemInfo.name) {
            case 'default': {
              await this.bg.whenReady();
              if (!tab?.id) return;
              await this.onClick(info, tab);
              break;
            }
            case 'createFolder': {
              await this.bg.whenReady();
              this.onCreateFolder();
              break;
            }
          }
          break;
        }
        case 'folder': {
          await this.bg.whenReady();
          if (!tab?.id || itemInfo.index === undefined) return;
          const folder = this.bgStore.requireConfig().folders[itemInfo.index];
          if (!folder) {
            // The folder list changed after this menu was built: sending the
            // torrent to the daemon's default directory would be silent and
            // wrong, so report it instead
            this.bg.torrentErrorNotify(getMessage('unexpectedError'));
            return;
          }
          await this.onClick(info, tab, folder.path);
          break;
        }
      }
    } catch (err) {
      logger.error('handleClick error', err);
    }
  };

  create(): Promise<void> {
    return oneThread(async () => {
      await contextMenusRemoveAll();
      const menuId = JSON.stringify({ type: 'action', name: 'default', source: 'main' });
      await contextMenusCreate({
        id: menuId,
        title: getMessage('addInTorrentClient'),
        contexts: MENU_CONTEXTS,
      });
      await this.createFolderMenu(menuId);
    });
  }

  async createFolderMenu(parentId: string): Promise<void> {
    const folders = this.bgStore.requireConfig().folders;
    if (this.bgStore.requireConfig().treeViewContextMenu) {
      await Promise.all(
        transformFoldersToTree(folders).map((menuItem) => {
          let name = menuItem.name;
          if (name === './') {
            name = getMessage('currentDirectory');
          }
          return contextMenusCreate({
            id: menuItem.id,
            parentId: menuItem.parentId || parentId,
            title: name,
            contexts: MENU_CONTEXTS,
          });
        })
      );
    } else {
      await Promise.all(
        folders.map((folder, index) => {
          return contextMenusCreate({
            id: JSON.stringify({ type: 'folder', index }),
            parentId: parentId,
            title: folder.name || folder.path,
            contexts: MENU_CONTEXTS,
          });
        })
      );
    }

    if (folders.length) {
      if (this.bgStore.requireConfig().putDefaultPathInContextMenu) {
        await contextMenusCreate({
          id: JSON.stringify({ type: 'action', name: 'default', source: 'folder' }),
          parentId: parentId,
          title: getMessage('defaultPath'),
          contexts: MENU_CONTEXTS,
        });
      }

      await contextMenusCreate({
        id: JSON.stringify({ type: 'action', name: 'createFolder' }),
        parentId: parentId,
        title: getMessage('add') + '...',
        contexts: MENU_CONTEXTS,
      });
    }
  }
}

/**
 * Collapse '.'/'..' segments and duplicate slashes in an already-'/'-joined
 * path, POSIX-style. Deliberately self-contained rather than delegating to
 * the 'path' module: that module is only POSIX here because webpack aliases
 * it to path-browserify — under plain Node (e.g. this file's own tests) it
 * resolves to the win32 implementation, which rewrites '/' back to '\\' and
 * silently flattens the whole folder tree.
 */
function posixNormalizePath(input: string): string {
  const isAbsolute = input.startsWith('/');
  const out: string[] = [];
  for (const segment of input.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') {
      if (out.length && out[out.length - 1] !== '..') {
        out.pop();
      } else if (!isAbsolute) {
        out.push('..');
      }
      continue;
    }
    out.push(segment);
  }
  const joined = out.join('/');
  if (isAbsolute) return '/' + joined;
  return joined || '.';
}

function transformFoldersToTree(folders: Folder[]): MenuItem[] {
  const placeFolderMap: Record<string, Folder> = {};
  const places: string[] = [];

  let sep: string | null = null;

  folders.forEach((folder) => {
    const place = folder.path;
    if (sep === null) {
      if (place.includes('/')) {
        sep = '/';
      } else if (place.includes('\\')) {
        sep = '\\';
      }
    }
    let normPath = place.split(/[\\/]/).join('/');
    normPath = posixNormalizePath(normPath);
    // Not the root itself: '/' would be left with no name, and the browser
    // refuses a menu item without a title, with every item made after it
    if (/\/$/.test(normPath) && normPath !== '/') {
      normPath = normPath.slice(0, -1);
    }
    placeFolderMap[normPath] = folder;
    places.push(normPath);
  });
  if (sep === null) {
    sep = '/';
  }

  // Maps a full path prefix to the display segment used for its menu node
  const lowKeyMap: Record<string, string> = {};
  const tree: Record<string, unknown> = {};
  places.forEach((place) => {
    const parts = place.split('/');
    if (parts[0] === '') {
      parts.unshift(parts.splice(0, 2).join(sep ?? '/'));
    }

    let parentThree: Record<string, unknown> = tree;
    parts.forEach((part, index) => {
      // Case-SENSITIVE key: Transmission daemons are overwhelmingly POSIX, so
      // '/data/Movies' and '/data/movies' are two different directories.
      // Folding them collapsed both into one menu entry pointing at whichever
      // came last, silently downloading into the wrong folder.
      const pathKey = parts.slice(0, index + 1).join('/');
      let caseKey = lowKeyMap[pathKey];
      if (!caseKey) {
        caseKey = lowKeyMap[pathKey] = part;
      }
      let subTree = parentThree[caseKey] as Record<string, unknown> | undefined;
      if (!subTree) {
        subTree = parentThree[caseKey] = {};
      }
      if (index === parts.length - 1) {
        subTree['./'] = place;
      }
      parentThree = subTree;
    });
  });

  const joinSingleParts = (tree: Record<string, unknown>, part: string) => {
    const subTree = tree[part];
    if (typeof subTree !== 'object' || subTree === null) return;

    const subParts = Object.keys(subTree as Record<string, unknown>);
    if (subParts.length === 1) {
      const subPart = subParts[0];
      if (subPart === './') {
        tree[part] = (subTree as Record<string, unknown>)[subPart];
      } else {
        const joinedPart = part + sep + subPart;
        delete tree[part];
        tree[joinedPart] = (subTree as Record<string, unknown>)[subPart];
        joinSingleParts(tree, joinedPart);
      }
    } else {
      subParts.forEach((subPart) => {
        joinSingleParts(subTree as Record<string, unknown>, subPart);
      });
    }
  };
  Object.keys(tree).forEach((part) => {
    joinSingleParts(tree, part);
  });

  const menus: MenuItem[] = [];
  const makeMenuItems = (tree: Record<string, unknown>, parentId?: string) => {
    Object.entries(tree).forEach(([name, item]) => {
      if (typeof item === 'object' && item !== null) {
        const branch = item as Record<string, unknown>;
        const id = JSON.stringify({ type: 'branch', index: menus.length });
        menus.push({
          name: name,
          id,
          parentId,
        });
        makeMenuItems(branch, id);
      } else {
        const place = item as string;
        const folder = placeFolderMap[place];
        const id = JSON.stringify({ type: 'folder', index: folders.indexOf(folder) });
        menus.push({
          name,
          id,
          parentId,
        });
      }
    });
  };
  makeMenuItems(tree);

  return menus;
}

const contextMenusRemoveAll = (): Promise<void> => {
  // Callback form: on Firefox the chrome.* namespace returns undefined, so
  // `await removeAll()` resolved immediately and the recreated items raced the
  // still-pending removal (leaving the user with no menu at all)
  return new Promise((resolve) => {
    chrome.contextMenus.removeAll(() => {
      // A failed removal is not fatal: create() reports its own errors
      void chrome.runtime.lastError;
      resolve();
    });
  });
};

const contextMenusCreate = async (details: chrome.contextMenus.CreateProperties): Promise<void> => {
  await new Promise<void>((resolve, reject) => {
    chrome.contextMenus.create(details, () => {
      const err = chrome.runtime.lastError;
      err ? reject(err) : resolve();
    });
  });
};

export default ContextMenu;
