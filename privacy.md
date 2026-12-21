# Privacy Policy - Transmission Easy Client

**Last updated: December 2026**

## In short

The extension's author receives nothing: no account, no analytics, no telemetry, no advertising.
The extension talks to **your** Transmission server, and to a website only when you add a torrent from it.

## What is stored, and where

**In your browser, on your device**

- Your settings, including the address of your server and, if it asks for one, your user name and password.
- Short notes that avoid repeating itself: which torrents and low disk space warnings you were already
  notified of, and which torrents it stopped after their seeding time.
- Until the browser closes: the session token your server gives, recent speeds for the graph, and the address
  you were typing during the first connection.
- A diagnostic log of recent errors. Server address, credentials and session token are removed from it. It
  leaves your device only if you copy it and send it to someone.

**In your browser account, only if you ask for it**

An online backup puts your settings, **including your user name and password**, in the sync storage of your
browser account (your Google or Firefox account, for example). It is off by default. You start one with
**Save to cloud**, on the **Backup** page of the settings, or by ticking **Keep an online backup** during the
first connection. **Remove from cloud**, on the same **Backup** page, deletes it.

During the first connection, the extension checks whether your browser account already holds a backup, to offer
to restore it.

## What is sent, and to whom

**To your Transmission server.** Commands, and the torrents you add. Your user name and password are sent only
to the server you configured. When you set up the connection, the extension tries the usual ports and paths of
the address you typed to find Transmission.

**To a website, when you add a torrent from it.** This happens when you choose **Add in Transmission** in the
right-click menu, or paste a link in the add window. The extension then:

- asks the site for the torrent, and follows the link to it if the address leads to a page. If it cannot
  download a pasted link, it passes that link to your server, which tries in its turn;
- uses the cookies your browser holds for that site, so that sites that need an account work. The extension
  does not store them or pass them on. From a private window or a Firefox container, your normal cookies are
  not used;
- tells the site which page the link comes from, as a browser does when you follow a link.

Files over 10 MB are refused, and so are answers from a private address (such as `192.168.x.x`) that a public
site redirects to.

## Why the extension asks for access to all websites

Your server can be at any address, and so can the sites you add torrents from.

- **On every page**, a very small script remembers which element you last right-clicked. It reads, sends and
  stores nothing else.
- **When you choose Add in Transmission**, and only in that tab, the extension clicks the chosen link or button
  for you and catches the torrent or magnet that comes out, instead of letting the browser save it. It stops
  listening as soon as it has it, or after a short wait (up to two minutes if the page asks you a question
  first). If you selected text, the magnets, links and hashes in it are used instead.

The extension does not record the pages you visit.

## Contact

For questions, [open an issue on GitHub](https://github.com/mthcore/Transmission-Easy-Client/issues).
