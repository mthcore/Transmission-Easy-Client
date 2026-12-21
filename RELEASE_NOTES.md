# Release notes

The newest version comes first. A feature that needs a recent server says so in brackets.

| Version | Date |
| --- | --- |
| [4.0.1](#401) | Not released yet |
| [4.0.0](#400) | December 21, 2026 |
| [3.5.0](#350) | Not released on its own, included in 4.0.0 |
| [3.4.0](#340) | August 22, 2026 |
| [3.3.1](#331) | August 21, 2026 |
| [3.3.0](#330) | August 15, 2026 |
| [3.2.1](#321) | February 19, 2026 |
| [3.2.0](#320) | February 14, 2026 |
| [3.1.1](#311) | February 3, 2026 |
| [3.1.0](#310) | January 2026 |
| [3.0.0](#300) | January 2026 |
| [2.2.2](#222) | April 2021 |

## 4.0.1

_Not released yet_

- Two libraries fewer: the list of filters and the menu of the settings are now drawn by the extension itself. They
  look and work as before.
- In Hebrew, the tick in the list of filters no longer touches the icon.
- When the popup is short, the list of filters scrolls instead of going past its edge.

## 4.0.0

_December 21, 2026_

A guided first connection, a modern layout, a new settings page, and every window redone. If you
come from 3.4.0, you also get all of [3.5.0](#350).

### Good to know when you update

- The classic layout stays the default. The modern one is in the settings, under **Display**.
- In the list of files, Shift + click adds to the selection instead of replacing it.
- The columns of that list have a new default order. If you had arranged yours, they stay as they are.

### New in 4.0.0

**First connection**

- A new installation is set up in the popup, in two or three steps. Paste the address of your server as your browser
  shows it: the port, the path and the encryption are worked out. The username and the password are only asked for
  when the server wants them.
- If you made an online backup, it is offered first, and gives everything back in one click.
- When the connection fails, the popup says why: no answer, refused by the server, not a Transmission, or a wrong
  password.

**Layouts and icons**

- A modern layout, with two lines per torrent, next to the classic one.
- Icons redrawn as one set. The magnet now looks like one, and is red; start is green.

**Settings**

- Settings are sorted by what they are for, each with a line that explains it.
- A search finds a setting on any page and lets you change it on the spot.
- One **Save** for every page. Cancel puts everything back, and closing the tab with unsaved changes asks first.
- A wrong value is explained next to its field. A setting that the server refuses stays on screen with the reason.
- The language can be chosen in the menu, and applies at once everywhere.
- The port is tested over IPv4 and IPv6 (Transmission 4.1+).
- uTP first, TCP first, or only one of them (Transmission 4.1+).
- The server can pick a new port each time it starts.

**Adding from a web page**

- **Add in Transmission** clicks the download button for you and takes the torrent or the magnet that comes out,
  before the browser saves it. On a title, it finds the download button of that row.
- It follows redirects, waiting pages and the page of a torrent, down to the file or the magnet.
- It uses your session on the site. In a private window, the cookies of your normal windows are never sent.
- It accepts selected text: a magnet, a link or a hash.
- When it cannot add a torrent, it says why: sign in first, several torrents on the page, refused by the site.

**Torrents**

- Files are listed in their folders, which fold and show the size and the progress of what they hold. A folder can
  be ticked, given a priority or renamed as a whole.
- Properties has four tabs: Info, Peers, Trackers and Limits. Trackers say when they were last contacted, when they
  will be next, and how many peers finished the download.
- Stop seeding after a given time, by tracker.
- Several links can be pasted at once when adding by URL, and a hash is found among other words.
- When adding by URL: start paused, priority, labels, and sequential download (Transmission 4.1+).
- The folder menu also offers the folders that your torrents already use.
- A sort button in the toolbar, and a filter for paused torrents.
- Waiting to be checked and waiting to download are now told apart.

**Speeds and disk space**

- Click a speed to limit it, from 50 kB/s to 50 MB/s, or **Custom** for any other value.
- A cross lifts the limit, and the temporary limits have their own icon.
- Low disk space turns orange, then red. You choose both levels, and can ask for a notification
  (Transmission 4.0+).

### Changed in 4.0.0

- Long lists open about four times faster and take far less memory: with 2,000 torrents, 8 MB instead of 47 MB in the
  popup, and 4 MB instead of 42 MB in the background.
- The list of files opens about five times faster on a torrent of thousands of files.
- The popup is easier on old computers: keeping a list of thousands of files open takes about a third of the
  processor time it did, and sorting a long list is about twice as fast.
- Every window has a title, a close button and one main button, which is red when it deletes.
- Giving a folder a priority on its row also resumes the files in it that were marked "Don't download".

### Fixed in 4.0.0

- On Firefox, a server reached over `http://` did not answer unless it was on the same computer.
- On Firefox, the window opened from the toolbar did not use its full height, so a long list did not scroll well.
- **Add in Transmission** did not work in tabs opened before the extension was installed or updated.
- A torrent that the server refused was reported as added.
- The server's error messages are shown in the language of the interface.
- After a server upgrade, the new features appear without reloading the extension.
- After a long server outage, the badge and the notifications stopped until the popup was opened.
- Moving or adding a torrent could use another folder if the list of folders changed while the window was open.
- After a server restart, the files and the peers shown could be those of another torrent.
- **Hide finished torrents** still showed complete torrents that had been stopped.
- A second Shift + click in the list of torrents could extend the selection from the wrong end.
- Letter shortcuts did not work with Caps Lock on.
- Enter on an item of the right-click menu also started or stopped the selection.
- The search did not find letters such as ł, ø or æ when typed as l, o or ae.
- In the folder menu shown as a tree, folders named with a number came first, and a folder `/` broke the menu.
- A torrent being checked could show 100% before the end.
- Some errors started with "undefined".
- After an update from 2.2.2, the address of the web interface was lost, and some switches could be turned off.
- A backup with a wrong port or an update interval of 0 is no longer restored as it is.

## 3.5.0

_Prepared in September 2026 and never released on its own. It is part of 4.0.0._

### New in 3.5.0

- Bandwidth groups: create them in the settings, and assign a torrent from its menu (Transmission 4.0+).
- Speed and peer limits for each torrent.
- The list of trackers that every new torrent receives can be edited (Transmission 4.0+).
- The list of files opens at once, even with thousands of them, and can be searched.
- **Add in Transmission** works with download buttons that run JavaScript.
- A Diagnostics page lists the recent warnings and errors, without your address or password, ready to paste into a
  report.

### Changed in 3.5.0

- Excluding a file from the download no longer resets its priority.

### Fixed in 3.5.0

- Keyboard shortcuts stopped working after a click on the checkbox of a row.
- Actions refused by the server did nothing, without a word. They now show an error.
- A filter on a deleted label left the list empty, with nothing to show why.
- Resizing a column could also move it.
- The settings page stayed stuck on an error when the connection was broken.
- The settings page showed the wrong theme for a moment, and Hebrew from left to right.
- Four messages were missing in every language but English and French.

### Security in 3.5.0

- A redirect can no longer lead the extension to an address of your local network.
- The background only answers the pages of the extension.
- A cloud backup that runs out of space no longer damages the previous one.

## 3.4.0

_August 22, 2026_

A full review of the extension, with about 150 bugs fixed.

### Fixed in 3.4.0

- **Firefox:** the extension could not be installed.
- **Adding:** the chosen folder was ignored, and torrents went to the default one.
- **Removing:** the focus was on "Yes", so pressing Enter by reflex could delete a torrent and its files.
- **Wrong torrent:** after a server restart, a selection or an open window could point to another torrent.
- **Notifications:** some completed downloads were missed, and others were announced twice.
- **Speed limits:** the menu offered 0, which froze every transfer.
- **Figures:** remaining size, ratio, seeds and peers, file progress and session totals.
- **Tables:** sorting by seeds and peers, resizing of six columns, folders in the list of files.
- **Cloud backup:** saving could destroy the existing copy, and failures were silent.
- **Settings:** a seed ratio of 0 could not be saved, and the days of the schedule unticked each other.
- **Network:** slow downloads of `.torrent` files were cut off, and some successful actions were reported as failed.
- **Start-up:** a failure left a blank screen. It now offers to try again.
- **Display:** dark theme, keyboard focus, right-to-left for Hebrew, and the "reduce motion" setting of the system.

### Security in 3.4.0

- Your login is only sent to Transmission, and no longer to other applications on the same address.
- Redirects to private addresses are refused, and the size of downloads is limited.

## 3.3.1

_August 21, 2026_

### Fixed in 3.3.1

- Cloud backup.

## 3.3.0

_August 15, 2026_

### New in 3.3.0

- Support for Transmission 4.0 to 4.2. Versions 2.x and 3.x work as before.
- Sequential download, from the menu of a torrent (Transmission 4.1+).
- Version of the server in the settings, number and type of files in the properties (Transmission 4.0+).
- The 24 languages are fully translated. More than a third of the texts used to appear in English.

### Fixed in 3.3.0

- The web interface opened from the popup showed an empty list the first time.
- The server settings could crash on a new installation.
- Restoring a backup checks its content, and warns before it changes the server.
- Port test over IPv6, remaining time of stalled torrents, rounding of the ratio.
- Some actions waited forever after a browser restart.

### Security in 3.3.0

- The password no longer appears in the address bar or in the history.

## 3.2.1

_February 19, 2026_

### Fixed in 3.2.1

- Removing a torrent with its files, with Transmission 4.1 and later.

## 3.2.0

_February 14, 2026_

### New in 3.2.0

- A properties window for each torrent: information, trackers and seeding limits.
- State of each tracker, and editing of their list.
- Ratio and idle limits for each torrent.
- Filter by label.
- 17 more server settings, among them the queue, the incomplete folder, the schedule and the script run after a
  download.
- The tables of peers and trackers can be resized, and the details can be copied.

### Changed in 3.2.0

- A request that fails because of the network is tried again.

## 3.1.1

_February 3, 2026_

### Fixed in 3.1.1

- **Rename**, in the menu of a torrent, did not open its window.

## 3.1.0

_January 2026_

### New in 3.1.0

- Dark theme, following the system or not.
- Search by name.
- Keyboard shortcuts.

### Changed in 3.1.0

- The code moved to TypeScript.

## 3.0.0

_January 2026_

First version of this project, based on the original one.

### Changed in 3.0.0

- Manifest V3, which browsers now require.
- New context menus and sharper icons.
- React 19, MobX 6 and Webpack 5.

## 2.2.2

_April 2021_

Last version of the [original project](https://github.com/Feverqwe/Transmission) by Feverqwe.
