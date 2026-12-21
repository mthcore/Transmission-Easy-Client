<p align="center">
  <img src="src/assets/icons/icon_128.png" width="96" alt="">
</p>

<h1 align="center">Transmission Easy Client</h1>

<p align="center">
  Manage the torrents of your <a href="https://transmissionbt.com">Transmission</a> server from your browser.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/transmission-easy-client/maheipipgbbioogeffjkampcllnbgggf"><b>Install for Chrome</b></a>
  &nbsp;|&nbsp; <a href="RELEASE_NOTES.md">Release notes</a>
  &nbsp;|&nbsp; <a href="https://github.com/mthcore/Transmission-Easy-Client/issues">Report a problem</a>
</p>

| Classic layout | Modern layout |
| --- | --- |
| ![The list of torrents in the classic layout](docs/screenshots/1-classic.png) | ![The same list in the modern layout](docs/screenshots/2-modern.png) |
| **The files of a torrent** | **Speed limits, in the dark theme** |
| ![The files of a torrent in their folders](docs/screenshots/6-files.png) | ![The menu of speed limits](docs/screenshots/3-dark.png) |
| **Adding by URL** | **Settings** |
| ![The window that adds a torrent by URL, with its options](docs/screenshots/4-add.png) | ![The settings page](docs/screenshots/5-settings.png) |

## What it does

**Add torrents**

- Right-click a link, a magnet, a hash or a download button on a web page, then **Add in Transmission**.
  It also works with links that do not end in `.torrent` and on sites you are signed in to.
- From the popup: paste one or more links, magnets or hashes, or pick or drop `.torrent` files.
- Choose the folder, the priority, the labels, and whether the torrent starts at once.

**Follow and sort them**

- Two layouts, classic and modern, each in light and dark.
- Search, sort, and filter by state or by label.
- Get a notification when a download completes or when the disk fills up.

**Control each torrent**

- Choose files and priorities, for one file or a whole folder.
- Edit trackers, and set speed, peer and seeding limits.
- Stop seeding after a given time, by tracker.

**Control the server**

- Limit a speed by clicking on it, or switch to the temporary limits.
- Change the server settings without leaving the browser: queue, folders, network, schedule, scripts.
- Back up your settings as text, or to your browser account.

## Install

| Browser | How |
| --- | --- |
| Chrome 111 or later | [Chrome Web Store](https://chromewebstore.google.com/detail/transmission-easy-client/maheipipgbbioogeffjkampcllnbgggf) |
| Firefox 140 or later | [Build it from source](#build-from-source) |
| Opera | [Build it from source](#build-from-source) |

It works with Transmission 2.x, 3.x and 4.x. What needs a recent server is only shown when yours supports it.

The interface is available in 24 languages: Chinese (Simplified and Traditional), Czech, Danish, Dutch,
English, French, German, Greek, Hebrew, Hungarian, Indonesian, Italian, Norwegian, Polish, Portuguese (Brazil),
Romanian, Russian, Spanish, Swedish, Thai, Turkish, Ukrainian and Vietnamese.

## Connect to your server

1. In Transmission, turn on remote access.
2. Open the popup. The first time, it asks for the address of your server: paste the one you open in your browser,
   for example `http://192.168.1.10:9091`.
3. Enter the username and the password if the server asks for them.

On a new computer, the popup offers to restore your online backup instead, if you made one. The connection can be
changed later in the settings, under **Connection**.

If it fails, **Diagnostics** in the settings lists the recent errors, without your address or password, ready to
paste into a [report](https://github.com/mthcore/Transmission-Easy-Client/issues).

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Ctrl+O` | Add torrent files |
| `Ctrl+U` | Add by URL |
| `Ctrl+A` | Select or deselect all |
| `Enter` | Start or stop the selection |
| `Delete` | Remove the selection |
| `F2` | Rename |
| `Ctrl+M` | Move |
| `Ctrl+I` | Properties |
| `Ctrl+Shift+R` | Start all |
| `Ctrl+Shift+S` | Stop all |
| `R` | Refresh |
| `Escape` | Close the window on top |

## Versions

| Date | Version | In short |
| --- | --- | --- |
| December 2026 | [4.0.0](RELEASE_NOTES.md#400) | Guided first connection, modern layout, new settings page, files in their folders |
| August 2026 | [3.4.0](RELEASE_NOTES.md#340) | About 150 fixes, and the Firefox version works again |
| August 2026 | [3.3.0](RELEASE_NOTES.md#330) | Transmission 4 support, 24 complete translations |
| February 2026 | [3.2.0](RELEASE_NOTES.md#320) | Torrent properties, trackers, seeding limits, labels |
| January 2026 | [3.0.0](RELEASE_NOTES.md#300) | New start from the original project, on Manifest V3 |

Everything that changed is in the [release notes](RELEASE_NOTES.md).

## Build from source

You need Node.js 22.22+, 24.15+ or 26+.

```bash
git clone https://github.com/mthcore/Transmission-Easy-Client.git
cd Transmission-Easy-Client
npm install
npm run build:firefox
```

| Command | Result |
| --- | --- |
| `npm run build` | Chrome, in `dist/chrome/src` |
| `npm run build:firefox` | Firefox, in `dist/firefox/src` |
| `npm run build:opera` | Opera, in `dist/opera/src` |
| `npm run release` | All three, packaged |
| `npm run watch` | Chrome, rebuilt at each change (`watch:firefox` for Firefox) |
| `npm test` | Unit tests |

Then load the folder:

- **Chrome:** `chrome://extensions`, developer mode, **Load unpacked**.
- **Opera:** `opera://extensions`, developer mode, **Load unpacked**.
- **Firefox:** `about:debugging#/runtime/this-firefox`, **Load Temporary Add-on**, and pick `manifest.json`.
  Firefox removes it when it closes.

## Privacy

Nothing is collected. The extension talks to your server, and to a site only when you add a torrent from it.
The details are in the [privacy policy](privacy.md).

## Contribute

Bug reports and pull requests are welcome. Branch from `develop`, and run `npm test` and `npm run lint` before
you open the pull request.

Forks are welcome too. If you publish one, please give it **its own name, icon and version numbers**, so that
people can tell which extension they have and where to report a problem.

## Credits and license

Based on [Transmission](https://github.com/Feverqwe/Transmission) by [Feverqwe](https://github.com/Feverqwe), and
maintained by [mthcore](https://github.com/mthcore). Released under the [MIT license](LICENSE).
