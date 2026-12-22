<div align="center">

<img src="cmd/navigator-mac/assets/modern/throbber-anim.gif" width="76" height="76" alt="The Netscape N logo, animated">

# Netscape Navigator for modern Macs

**It looks like 2003. It runs today's web.**

The Netscape 7.02 window from Mac OS 9, rebuilt around a current Chromium engine.

<img src="docs/images/loading.gif" width="860" alt="Netscape loading its 1994 welcome page while the N logo animates in the corner">

<sub>Netscape's 1994 welcome page, loading at modem speed. Yours will be faster.</sub>

</div>

## What you get

- **The real look.** The toolbar buttons, icons and logo are the original artwork from the Netscape 7.02 installer, shown at their original size.
- **The real animation.** The N in the corner lights up while a page loads and settles when it's done.
- **Modern websites.** Pages are drawn by Chromium, so video, web apps and WebGL work.
- **Chrome extensions.** Install them from the Chrome Web Store, a file or a folder.
- **Privacy by default.** No analytics or crash reports, common trackers are blocked, and history is never saved to disk.
- **The good old details.** My Sidebar, the Personal Toolbar, Netscape scrollbars, and a collapse box that rolls the window up into its title bar.

![Three tabs open, with Wikipedia's Netscape Navigator article in front and bookmarks in My Sidebar](docs/images/browse.png)

## Install it

You need:

- macOS 13 or later
- [Node.js](https://nodejs.org) 22.12 or later
- Apple's command line tools (`xcode-select --install`)

Then:

```sh
git clone https://github.com/samirspatel/netscape.git
cd netscape
make
```

The first run downloads the browser engine. After that, `make` builds the app and opens it.

To keep it, drag `Netscape Navigator.app` from `cmd/navigator-mac/dist` into your Applications folder.

> Built and tested on an Apple silicon Mac running macOS 27. Other setups should work but haven't been tried.

## Use it

**Go somewhere.** Type an address in the location field and press Return. Type anything else to search.

**Search.** Type some words and click **Search**, or use the Search panel in My Sidebar. Pick Google, DuckDuckGo or Bing in Preferences.

**Go home.** Click the N logo. To change your home page, open **Netscape Navigator > Preferences**.

**Bookmark a page.** Click the small icon to the left of the address, or press <kbd>Cmd</kbd> <kbd>D</kbd>.

**Make more room.** Click the small ridged handles at the left end of the toolbars to fold them away. Press <kbd>F9</kbd> to hide My Sidebar.

**Roll up the window.** Click the box at the far right of the title bar. Click it again to roll it back down.

**Add an extension.** Open **Tools > Extensions**, paste a Chrome Web Store address, and click **Install**.

**Clear your tracks.** Choose **Tools > Clear Private Data**. This signs you out of websites but keeps your bookmarks, extensions and downloads.

<img src="docs/images/preferences.png" width="460" alt="The Preferences window: home page, search engine, Netscape scrollbars, default browser and private data">

### Keyboard shortcuts

| Do this | Press |
| --- | --- |
| New tab / new window | `Cmd+T` / `Cmd+N` |
| Close tab / close window | `Cmd+W` / `Cmd+Shift+W` |
| Next / previous tab | `Ctrl+Tab` / `Ctrl+Shift+Tab` |
| Jump to the location field | `Cmd+L` |
| Search the web | `Cmd+K` |
| Back / forward | `Cmd+[` / `Cmd+]` |
| Reload / stop | `Cmd+R` / `Cmd+.` |
| Find in page | `Cmd+F` |
| Zoom in / out / reset | `Cmd+=` / `Cmd+-` / `Cmd+0` |
| Bookmarks / history | `Cmd+B` / `Cmd+Y` |
| Downloads / extensions | `Cmd+Shift+J` / `Cmd+Shift+E` |
| Show or hide My Sidebar | `F9` |

## Good to know

- **Netflix and other copy-protected video won't play.** Electron doesn't include the component they need.
- **Some extensions are limited**, mainly those that rely on Chrome sync or a companion desktop app.
- **Mail, AIM and Radio are nostalgia.** The buttons are there, but they lead to today's websites or a sidebar panel, not the original services.
- **To update**, run `git pull`, then `make`.

## For developers

![A WebGL demo running in the Netscape window](docs/images/webgl.png)

| Where | What |
| --- | --- |
| [`cmd/navigator-mac/src`](cmd/navigator-mac/src) | Windows, tabs, menus, downloads, privacy and extensions |
| [`cmd/navigator-mac/ui`](cmd/navigator-mac/ui) | The Netscape window and its dialogs |
| [`cmd/navigator-mac/assets/modern`](cmd/navigator-mac/assets/modern) | Original Netscape 7.02 artwork |
| Everything else | Netscape's 1998 source code, kept for history |

Run `make start` to launch from source without building the app.

The 1998 code targets compilers and Macs from that era and doesn't build on current macOS. Its original build notes are in [`README/mozilla`](README/mozilla).

## Credits and license

The 1998 source code is under the [Netscape Public License](LICENSE). See also [LEGAL](LEGAL).

The Netscape name, N logo, animation and theme artwork belong to their owners and **are not covered by that license**. This is an unofficial fan project, not affiliated with or endorsed by Netscape or its owners.
