<p align="center">
  <img src="src/assets/icons/icon_128.png" width="96" alt="">
</p>

<h1 align="center">Transmission Easy Client</h1>

<p align="center">
  Manage the torrents of your <a href="https://transmissionbt.com">Transmission</a> server from your browser.
</p>

<p align="center">
  <a href="https://chromewebstore.google.com/detail/transmission-easy-client/maheipipgbbioogeffjkampcllnbgggf"><b>Install for Chrome</b></a>
  &nbsp;|&nbsp; <a href="https://addons.mozilla.org/firefox/addon/transmission-easy-client-app/"><b>Install for Firefox</b></a>
  &nbsp;|&nbsp; <a href="RELEASE_NOTES.md">Release notes</a>
  &nbsp;|&nbsp; <a href="https://github.com/mthcore/Transmission-Easy-Client/issues">Report a problem</a>
</p>

## Features

<table>
<tr>
<td width="50%"><img src="docs/screenshots/1-classic.png" alt="The list of torrents in the classic layout"></td>
<td width="50%">

### Follow your downloads

- **Progress, speed, ratio and time left** of each torrent
- **Search** by name, and **sort** on any column
- **Filters** by state and by label
- **Notification** when a download completes
- **Speeds, totals and free disk space** at the bottom

</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/4-add.png" alt="The window that adds a torrent by URL, with its options"></td>
<td width="50%">

### Add torrents

- **Right-click** a link, a magnet or a download button, then **Add in Transmission**
- **Selected text**: a magnet, a link or a hash
- **Several links** pasted at once
- **`.torrent` files**, picked or dropped on the popup
- **Sites you are signed in to**, with your session
- **Options for a link**: folder, priority, labels, start paused, sequential download

</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/6-files.png" alt="The files of a torrent in their folders"></td>
<td width="50%">

### Manage a torrent

- **Files in their folders**: choose what to download and give priorities
- **Start, stop, check, move or remove** one torrent or a whole selection
- **Trackers and peers**: see their state, edit the trackers
- **Limits of its own** for speed, peers, ratio and idle time
- **Rename it**, give it labels, change its place in the queue

</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/3-dark.png" alt="The menu of speed limits, in the dark theme"></td>
<td width="50%">

### Control speed and disk space

- **Speed limits** in one click, from 50 kB/s to 50 MB/s or your own value
- **Temporary limits**, by hand or on a schedule
- **Automatic stop of seeding** at a ratio, or after a time set for each tracker
- **Low disk space** shown in orange, then red, with a notification if you want one

</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/2-modern.png" alt="The list of torrents in the modern layout"></td>
<td width="50%">

### Make it yours

- **Two layouts**: classic, in columns, or modern, on two lines
- **Light and dark themes**, or the one of your system
- **24 languages**, changed from the menu
- **[Keyboard shortcuts](#keyboard-shortcuts)** for the common actions

</td>
</tr>
<tr>
<td width="50%"><img src="docs/screenshots/5-settings.png" alt="The settings page"></td>
<td width="50%">

### Set up the server

- **Guided first connection** in the popup
- **Server settings**: folders, queue, network, port, blocklist, scripts
- **Search** through all the settings
- **Backup** as text or in your browser account
- **Diagnostics** that list the recent errors

</td>
</tr>
</table>

## Install

| Browser | How |
| --- | --- |
| Chrome 111 or later | [Chrome Web Store](https://chromewebstore.google.com/detail/transmission-easy-client/maheipipgbbioogeffjkampcllnbgggf) |
| Firefox 140 or later | [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/transmission-easy-client-app/). Mozilla is still reviewing it: until the page opens, [try the package of the release](https://github.com/mthcore/Transmission-Easy-Client/releases/latest) |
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
