# Transmission Easy Client

A browser extension that adds a Transmission WebUI directly in your web browser. Manage your torrents without leaving your browser.

> **Forked from [Feverqwe/Transmission](https://github.com/Feverqwe/Transmission)**

## Screenshots

| Classic layout | Modern layout |
| -------------- | ------------- |
| ![Torrent list in the classic layout](docs/screenshots/1-classic.png) | ![Torrent list in the modern layout](docs/screenshots/2-modern.png) |
| ![Modern layout in the dark theme, with the speed limits open](docs/screenshots/3-dark.png) | ![Adding a torrent by URL, with its options](docs/screenshots/4-add.png) |
| ![Settings page](docs/screenshots/5-settings.png) | ![Disk space warning in the settings](docs/screenshots/6-notifications.png) |

## Features

- Add torrents via URL, magnet links, or torrent files
- Context menu integration for quick torrent adding — works on links that do not
  end in `.torrent`, sites you are signed in to, selected magnets, AND on the JavaScript
  download buttons of modern trackers
- Real-time torrent status monitoring
- Speed graphs and statistics
- File priority management, with search and actions that apply to a whole folder
- Label/category organization
- Multiple download directories support
- Notifications on download completion, and when the disk runs out of space
- **Two layouts** for the popup, classic and modern
- Alternative speed limits (turtle mode)
- Cloud settings sync
- **Dark mode** with system preference detection
- **Search/filter** torrents by name
- **Keyboard shortcuts** for power users
- **Transmission 4.x support** - sequential download toggle, daemon version display, file count/content type in torrent details, while staying fully compatible with older 2.x/3.x daemons
- **Torrent Details dialog** with tabbed info, tracker management, and per-torrent seed and bandwidth limits
- **Bandwidth groups** - assign a torrent to a group from its context menu, create and edit groups from the Server tab (Transmission 4.0+)
- **Diagnostics tab** - recent warnings and errors, redacted and ready to paste into a bug report
- Secure Web UI login (no credentials in the URL) and hardened backup/restore

## Supported Browsers

- Google Chrome (111+)
- Mozilla Firefox (140+), Firefox for Android (142+)
- Opera

## Supported Languages

All 24 languages are fully translated: Czech, Danish, Dutch, English, French,
German, Greek, Hebrew, Hungarian, Indonesian, Italian, Norwegian Bokmål,
Polish, Portuguese (Brazil), Romanian, Russian, Simplified Chinese, Spanish,
Swedish, Thai, Traditional Chinese, Turkish, Ukrainian, Vietnamese.

## Installation

### From a Store

[Chrome Web Store](https://chromewebstore.google.com/detail/transmission-easy-client/maheipipgbbioogeffjkampcllnbgggf),
or the [releases](https://github.com/mthcore/Transmission-Easy-Client/releases) of this
repository. The settings page shows which version you run, at the bottom of its menu.

### From Source

Requires Node.js 22.22+, 24.15+, or 26+ (an Active or Maintenance LTS line).

```bash
# Clone the repository
git clone https://github.com/mthcore/Transmission-Easy-Client.git
cd Transmission-Easy-Client

# Install dependencies
npm install

# Build for all browsers
npm run release
```

The built extension will be in the `./dist` folder.

### Build Commands

| Command                  | Description                        |
| ------------------------ | ---------------------------------- |
| `npm run build`          | Build for Chrome (production)      |
| `npm run build:firefox`  | Build for Firefox (production)     |
| `npm run build:opera`    | Build for Opera (production)       |
| `npm run watch`          | Build for Chrome with watch mode   |
| `npm run watch:firefox`  | Build for Firefox with watch mode  |
| `npm run release`        | Build and package for all browsers |

## Configuration

1. Click on the extension icon and go to **Options**
2. Under **Connection**, fill in your Transmission server. A whole URL can be pasted as
   the address: the port and SSL are filled in from it
   - **Address**: Your Transmission server address
   - **Port**: RPC port (default: 9091)
   - **Path**: RPC path (default: /transmission/rpc)
   - **Username/Password**: If authentication is enabled
   - **Use SSL**: Enable for HTTPS connections
3. Press **Save**: the connection is checked at once

## Usage

- **Popup**: Click the extension icon to view and manage torrents
- **Context Menu**: Right-click on any torrent/magnet link to add it
- **Drag & Drop**: Drag torrent files onto the popup
- **Search**: Click the magnifying glass icon to filter torrents by name

## Keyboard Shortcuts

| Shortcut | Action |
| -------- | ------ |
| `R` | Refresh torrent list |
| `Ctrl+A` | Select/deselect all torrents |
| `Ctrl+O` | Add torrent from file |
| `Ctrl+U` | Add torrent from URL |
| `Ctrl+I` | Show torrent properties |
| `Ctrl+M` | Move selected torrents |
| `F2` | Rename selected torrent |
| `Ctrl+Shift+R` | Start all torrents |
| `Ctrl+Shift+S` | Stop all torrents |
| `Delete` | Remove selected torrents |
| `Enter` | Start/stop selected torrents |
| `Escape` | Close dialogs or file list |

---

## Changelog

> See [RELEASE_NOTES.md](RELEASE_NOTES.md) for the full release history.

### Version 4.0.0 (December 2026)

- **Modern layout** of the popup, next to the classic one, which stays the default
- **New settings page** — settings sorted by purpose and explained, a search across all
  of them, one save for every page, and errors shown next to the field
- **Language choice** in the settings, among the 24 available
- **Stop after a seeding time**, by tracker
- **Options when adding by URL** — start paused, priority and labels
- **Paused filter**, known destinations in the folder menu, and the server's error
  messages in the language of the interface
- **Adding from a web page** follows a link to its torrent, whatever its address
- **Sorting** from the toolbar, sequential download by default, and port tests over IPv4
  and IPv6
- **Status bar** — click a speed to limit it, and a warning when the disk fills up
- 2154 tests (up from 1851)

### Version 3.5.0 (September 2026)

- **Features the daemon already spoke** — bandwidth groups, per-torrent speed and peer
  limits, and the default tracker list were implemented in the background and reachable
  from no page; they now have interfaces
- **File list** — draws only the rows on screen, so a season pack opens at once, and
  gains a name filter and actions that apply to a whole folder
- **Excluding a file no longer discards its priority** — the one deliberate change in
  behaviour
- **Diagnostics tab** — warnings and errors were compiled out of every released build,
  so a failure was observable by nobody; recent ones are kept and can be copied into a
  bug report with the extension, browser and daemon versions
- **"Add to Transmission" on modern trackers** whose download button runs JavaScript
  instead of linking to a .torrent file
- 1851 tests (up from 490)

### Version 3.4.0 (August 2026)

- **Deep audit: three review passes, ~150 verified bug fixes** — see
  [RELEASE_NOTES.md](RELEASE_NOTES.md) for the full list
- **Firefox build repaired** — it declared a background type Firefox never
  supported and could not be installed at all
- **Security** — the Basic-auth header is scoped to the Transmission paths,
  requests are not followed onto private addresses, and the background only
  answers the extension's own pages

### Version 3.3.0 (August 2026)

- **Transmission 4.0-4.2 support**, with 2.x/3.x compatibility kept
- **Sequential download** toggle, daemon version display, file count/content type in torrent details
- **Web UI login fixed** and hardened - credentials injected as a header instead of leaking into the URL
- **Backup/restore hardened**, with validation before repointing the extension at a different server
- **All 24 languages fully translated**
- Crash fix on the Server settings page, plus numerous correctness and security fixes
- 351 tests (up from 157)

### Version 3.2.0 (February 2026)

- **Torrent Details dialog** with tabbed info (Info, Trackers, Seed Limits)
- **Tracker management** and **per-torrent seed limits**
- **Label filtering**, **resizable columns**, and 17 new server settings

### Version 2.2.2 (Original)

Last version from [Feverqwe/Transmission](https://github.com/Feverqwe/Transmission).

---

## Contributing

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

### Publishing Your Own Version

Forks are welcome, and the license allows you to publish them. If you do, please give
yours **its own name, icon and version numbers**. Two extensions with the same name and
different versions leave people unable to tell which one they have, and where to report
a problem.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Credits

- Original project by [Feverqwe](https://github.com/Feverqwe)
- Fork maintained by [mthcore](https://github.com/mthcore)
