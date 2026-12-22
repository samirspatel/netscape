// One Navigator window: the Netscape 7 chrome page underneath, with a Chromium
// WebContentsView per tab laid over the hole the chrome leaves for content.
const { BrowserWindow, WebContentsView, Menu, clipboard, dialog, screen, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const store = require("./store");
const urls = require("./urls");

const TITLEBAR_HEIGHT = 22;
const MIN_WIDTH = 640;
const MIN_HEIGHT = 360;
const POPUP_MIN = { width: 320, height: 220 };
const PAGE_PREFS = { contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: true };

const windows = new Set();
let nextTabId = 1;
let scrollbarCss = null;

function classicScrollbarCss() {
  if (scrollbarCss) return scrollbarCss;
  const art = (name) => {
    const file = path.join(__dirname, "..", "assets", "modern", name + ".gif");
    return `url(data:image/gif;base64,${fs.readFileSync(file).toString("base64")})`;
  };
  const box = "border: 1px solid #000; background: #b1bbc5 center no-repeat; box-shadow: inset 1px 1px #e4ebf2, inset 2px 2px #c3cad2, inset -1px -1px #8f9dad, inset -2px -2px #a4afbb;";
  scrollbarCss = `
    ::-webkit-scrollbar { width: 15px; height: 15px; }
    ::-webkit-scrollbar-track:vertical { background: ${art("slider-vrt")} repeat-y; }
    ::-webkit-scrollbar-track:horizontal { background: ${art("slider-hrz")} repeat-x; }
    ::-webkit-scrollbar-thumb { ${box} }
    ::-webkit-scrollbar-thumb:vertical { min-height: 18px; background-image: ${art("thumb-vrt-grip")}; }
    ::-webkit-scrollbar-thumb:horizontal { min-width: 18px; background-image: ${art("thumb-hrz-grip")}; }
    ::-webkit-scrollbar-thumb:active { background-color: #c2ccd6; }
    ::-webkit-scrollbar-button:single-button { display: block; width: 15px; height: 15px; box-sizing: border-box; ${box} }
    ::-webkit-scrollbar-button:single-button:active { background-color: #9ca8b4; box-shadow: inset 1px 1px #708092, inset -1px -1px #8795a4; }
    ::-webkit-scrollbar-button:single-button:vertical:decrement { background-image: ${art("btn-up")}; }
    ::-webkit-scrollbar-button:single-button:vertical:increment { background-image: ${art("btn-dn")}; }
    ::-webkit-scrollbar-button:single-button:horizontal:decrement { background-image: ${art("btn-lft")}; }
    ::-webkit-scrollbar-button:single-button:horizontal:increment { background-image: ${art("btn-rit")}; }
    ::-webkit-scrollbar-corner { background: #b1bbc5; }
  `;
  return scrollbarCss;
}

function openExternal(url, parent) {
  const scheme = url.split(":")[0];
  if (scheme === "mailto") {
    shell.openExternal(url);
    return;
  }
  dialog.showMessageBox(parent, {
    type: "question",
    message: `Open this link in another application?`,
    detail: url.length > 300 ? url.slice(0, 300) + "..." : url,
    buttons: ["Open", "Cancel"],
    defaultId: 0,
    cancelId: 1,
  }).then((r) => {
    if (r.response === 0) shell.openExternal(url).catch(() => {});
  });
}

class NavigatorWindow {
  constructor({ url, adopt, popup = false, size } = {}) {
    const work = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
    const saved = !popup && store.prefs.bounds;
    const other = NavigatorWindow.focused();
    let bounds = {
      width: Math.min(saved?.width || 1120, work.width),
      height: Math.min(saved?.height || 860, work.height),
    };
    if (popup) {
      bounds.width = Math.min(Math.max((size?.width || 520) + 14, POPUP_MIN.width), work.width);
      bounds.height = Math.min(Math.max((size?.height || 600) + 95, POPUP_MIN.height), work.height);
    }
    if (other && !other.win.isDestroyed()) {
      const o = other.win.getBounds();
      bounds.x = Math.min(o.x + 22, work.x + work.width - bounds.width);
      bounds.y = Math.min(o.y + 22, work.y + work.height - bounds.height);
    } else if (saved && screen.getDisplayMatching(saved).workArea) {
      const area = screen.getDisplayMatching(saved).workArea;
      bounds.x = Math.min(Math.max(saved.x, area.x), area.x + area.width - bounds.width);
      bounds.y = Math.min(Math.max(saved.y, area.y), area.y + area.height - bounds.height);
    }

    this.popup = popup;
    this.min = popup ? POPUP_MIN : { width: MIN_WIDTH, height: MIN_HEIGHT };
    this.tabs = [];
    this.active = null;
    this.shaded = null;
    this.fullscreenTab = null;
    this.find = { text: "", current: 0, total: 0 };
    this.insets = { left: 6, top: 124, right: 6, bottom: 26 };
    this.sendQueued = false;

    this.win = new BrowserWindow({
      ...bounds,
      minWidth: this.min.width,
      minHeight: this.min.height,
      title: "Netscape",
      frame: false,
      roundedCorners: false,
      show: false,
      backgroundColor: "#c7d0d9",
      webPreferences: { ...PAGE_PREFS, spellcheck: false, preload: path.join(__dirname, "preload.js") },
    });
    windows.add(this);

    this.suggestions = new WebContentsView({
      webPreferences: { ...PAGE_PREFS, preload: path.join(__dirname, "preload.js") },
    });
    this.suggestions.setVisible(false);
    this.win.contentView.addChildView(this.suggestions);
    this.suggestionsReady = this.suggestions.webContents.loadFile(path.join(urls.UI_DIR, "suggest.html"));

    this.win.loadFile(path.join(urls.UI_DIR, "chrome.html"));
    // The chrome page must never navigate away, whatever gets dropped on it.
    this.win.webContents.on("will-navigate", (event) => event.preventDefault());
    // Not "ready-to-show": it does not fire for a second window while that is hidden.
    this.win.webContents.once("did-finish-load", () => this.win.show());

    this.win.on("resize", () => this.layout());
    this.win.on("enter-full-screen", () => this.layout());
    this.win.on("leave-full-screen", () => {
      // Escape or Mission Control can end full screen without telling the page,
      // which would then keep covering the toolbars.
      const page = this.fullscreenTab?.contents;
      this.fullscreenTab = null;
      if (page && !page.isDestroyed()) {
        page.executeJavaScript("document.fullscreenElement && document.exitFullscreen()", true).catch(() => {});
      }
      this.layout();
    });
    this.win.on("focus", () => {
      this.win.webContents.send("window-focus", true);
      NavigatorWindow.onChange?.();
    });
    this.win.on("blur", () => {
      if (this.win.isDestroyed()) return;
      this.hideSuggestions();
      this.win.webContents.send("window-focus", false);
    });
    this.win.on("close", () => {
      if (!this.popup && !this.shaded && !this.win.isFullScreen()) store.setPrefs({ bounds: this.win.getNormalBounds() });
    });
    this.win.on("closed", () => {
      store.off("change", this.onStore);
      windows.delete(this);
      for (const tab of this.tabs) if (!tab.contents.isDestroyed()) tab.contents.close();
      if (!this.suggestions.webContents.isDestroyed()) this.suggestions.webContents.close();
      this.tabs = [];
      NavigatorWindow.onChange?.();
    });

    this.onStore = () => this.send();
    store.on("change", this.onStore);

    if (adopt) this.addTab({ adopt });
    else this.addTab({ url: url || NavigatorWindow.homeUrl() });
  }

  static homeUrl() {
    return urls.normalizeInput(store.prefs.home, store.prefs.engine);
  }

  static setClassicScrollbars(on) {
    if (on === store.prefs.classicScrollbars) return;
    store.setPrefs({ classicScrollbars: on });
    for (const w of windows) for (const t of w.tabs) t.contents.reload();
  }

  static all() {
    return [...windows];
  }

  static focused() {
    const win = BrowserWindow.getFocusedWindow();
    return [...windows].find((w) => w.win === win) || [...windows].pop() || null;
  }

  static fromSender(contents) {
    return [...windows].find((w) => w.win.webContents === contents || w.suggestions.webContents === contents) || null;
  }

  static ownerOf(contents) {
    return [...windows].find((w) => w.tabs.some((t) => t.contents === contents)) || null;
  }

  get contents() {
    return this.active?.contents || null;
  }

  // ---- tabs ----

  addTab({ url, adopt, activate = true, after = null } = {}) {
    const view = new WebContentsView(
      adopt ? { webContents: adopt.webContents, webPreferences: { ...adopt.webPreferences, ...PAGE_PREFS } } : { webPreferences: PAGE_PREFS }
    );
    view.setBackgroundColor("#ffffff");
    view.setVisible(false);
    const tab = {
      id: nextTabId++, view, contents: view.webContents,
      title: "", favicon: "", loading: false, progress: 0, status: "", hover: "",
      pending: "", started: 0, error: null,
    };
    const index = after ? this.tabs.indexOf(after) + 1 : this.tabs.length;
    this.tabs.splice(index, 0, tab);
    this.win.contentView.addChildView(view);
    this.win.contentView.addChildView(this.suggestions);
    this.watch(tab);
    NavigatorWindow.extensionHost?.addTab(tab.contents, this.win);
    if (activate || !this.active) this.selectTab(tab);
    if (url) this.load(tab, url);
    this.send();
    return tab;
  }

  selectTab(tab) {
    if (!tab || tab === this.active) return;
    const previous = this.active;
    if (previous && !previous.contents.isDestroyed()) previous.contents.stopFindInPage("clearSelection");
    this.active = tab;
    this.find = { text: this.find.text, current: 0, total: 0 };
    this.hideSuggestions();
    this.layout();
    NavigatorWindow.extensionHost?.selectTab(tab.contents);
    this.send();
  }

  // Goes through beforeunload; the "destroyed" handler does the bookkeeping.
  closeTab(tab = this.active) {
    if (tab && !tab.contents.isDestroyed()) tab.contents.close({ waitForBeforeUnload: true });
  }

  removeTab(tab) {
    const index = this.tabs.indexOf(tab);
    if (index < 0 || this.win.isDestroyed()) return;
    this.tabs.splice(index, 1);
    this.win.contentView.removeChildView(tab.view);
    if (this.fullscreenTab === tab) this.fullscreenTab = null;
    if (!this.tabs.length) {
      this.win.close();
      return;
    }
    if (this.active === tab) {
      this.active = null;
      this.selectTab(this.tabs[Math.min(index, this.tabs.length - 1)]);
      this.focusPage();
    }
    this.send();
  }

  moveTab(id, toIndex) {
    const from = this.tabs.findIndex((t) => t.id === id);
    if (from < 0) return;
    const [tab] = this.tabs.splice(from, 1);
    this.tabs.splice(Math.max(0, Math.min(toIndex, this.tabs.length)), 0, tab);
    this.send();
  }

  stepTab(delta) {
    const index = this.tabs.indexOf(this.active);
    this.selectTab(this.tabs[(index + delta + this.tabs.length) % this.tabs.length]);
    this.focusPage();
  }

  newTab() {
    this.addTab({ url: "about:blank" });
    this.focusLocation();
  }

  load(tab, url) {
    if (urls.isExternalScheme(url)) {
      openExternal(url, this.win);
      return;
    }
    tab.pending = url === "about:blank" ? "" : url;
    tab.error = null;
    let target = url;
    if (url === urls.ABOUT_PAGE) target += "?engine=" + encodeURIComponent(store.prefs.engine) + "&chrome=" + process.versions.chrome;
    // Failures are reported through did-fail-load.
    tab.contents.loadURL(target).catch(() => {});
    this.send();
  }

  navigate(url) {
    if (!this.active) return;
    this.load(this.active, url);
    this.focusPage();
  }

  reload(hard = false) {
    if (!this.contents) return;
    if (this.active.error) this.load(this.active, this.active.error.url);
    else if (hard) this.contents.reloadIgnoringCache();
    else this.contents.reload();
  }

  watch(tab) {
    const { contents } = tab;
    const live = () => !this.win.isDestroyed() && !contents.isDestroyed();
    const update = () => live() && this.send();

    contents.setVisualZoomLevelLimits(1, 3).catch(() => {});

    contents.setWindowOpenHandler(({ url, disposition, features }) => {
      if (urls.isExternalScheme(url)) {
        openExternal(url, this.win);
        return { action: "deny" };
      }
      // Hand the real window back to the page so sign-in popups keep their opener.
      return {
        action: "allow",
        outlivesOpener: true,
        overrideBrowserWindowOptions: { webPreferences: PAGE_PREFS },
        createWindow: (options) => {
          if (disposition === "new-window") {
            const num = (key) => Number(new RegExp(`(?:^|,)\\s*(?:inner)?${key}=(\\d+)`, "i").exec(features || "")?.[1]) || 0;
            const created = new NavigatorWindow({ adopt: options, popup: Boolean(features), size: { width: num("width"), height: num("height") } });
            return created.tabs[0].contents;
          }
          return this.addTab({ adopt: options, activate: disposition !== "background-tab", after: this.active }).contents;
        },
      };
    });

    contents.on("will-frame-navigate", (event) => {
      if (!urls.isExternalScheme(event.url)) return;
      event.preventDefault();
      openExternal(event.url, this.win);
    });
    contents.on("did-start-loading", () => {
      tab.loading = true;
      tab.started = Date.now();
      tab.progress = 0.1;
      tab.status = "Connecting...";
      update();
    });
    contents.on("did-start-navigation", (event) => {
      if (!event.isMainFrame || event.isSameDocument) return;
      const host = urls.hostOf(event.url);
      tab.error = null;
      tab.status = host ? `Resolving host ${host}...` : "Loading...";
      update();
    });
    contents.on("did-navigate", (_event, url) => {
      tab.pending = "";
      tab.favicon = "";
      tab.title = "";
      tab.progress = Math.max(tab.progress, 0.4);
      const host = urls.hostOf(url);
      tab.status = host ? `Transferring data from ${host}...` : "Loading...";
      store.addHistory(url);
      if (store.prefs.classicScrollbars && !url.startsWith("devtools:")) {
        // User origin: a site that styles or hides its own scrollbars still wins.
        contents.insertCSS(classicScrollbarCss(), { cssOrigin: "user" }).catch(() => {});
      }
      update();
    });
    contents.on("did-navigate-in-page", (_event, url, isMainFrame) => {
      if (isMainFrame) store.addHistory(url, contents.getTitle());
      update();
    });
    contents.on("dom-ready", () => {
      tab.progress = Math.max(tab.progress, 0.7);
      // Reloading after a crash repeats the old title without an update event.
      tab.title = tab.title || contents.getTitle();
      update();
    });
    contents.on("did-stop-loading", () => {
      tab.loading = false;
      tab.pending = "";
      tab.progress = 0;
      const seconds = ((Date.now() - tab.started) / 1000).toFixed(3);
      tab.status = tab.error ? "Document: Failed" : `Document: Done (${seconds} secs)`;
      update();
    });
    contents.on("did-fail-load", (_event, code, description, url, isMainFrame) => {
      if (!isMainFrame || code === -3) return;
      tab.error = { url, code, description };
      tab.pending = "";
      this.showError(tab);
      update();
    });
    contents.on("page-title-updated", (_event, title) => {
      tab.title = title;
      store.titleHistory(contents.getURL(), title);
      update();
    });
    contents.on("page-favicon-updated", (_event, icons) => {
      tab.favicon = icons.find((icon) => /^(https?|data):/.test(icon)) || "";
      update();
    });
    contents.on("update-target-url", (_event, url) => {
      tab.hover = url;
      update();
    });
    contents.on("found-in-page", (_event, result) => {
      this.find.current = result.activeMatchOrdinal;
      this.find.total = result.matches;
      update();
    });
    contents.on("enter-html-full-screen", () => {
      this.fullscreenTab = tab;
      this.layout();
    });
    contents.on("leave-html-full-screen", () => {
      this.fullscreenTab = null;
      this.layout();
    });
    contents.on("before-input-event", (_event, input) => {
      if (input.type === "keyDown" && input.key === "Escape" && tab.loading && !this.fullscreenTab) contents.stop();
    });
    contents.on("will-prevent-unload", (event) => {
      const choice = dialog.showMessageBoxSync(this.win, {
        type: "question",
        message: "Leave this page?",
        detail: "Changes you made may not be saved.",
        buttons: ["Leave", "Stay"],
        defaultId: 0,
        cancelId: 1,
      });
      if (choice === 0) event.preventDefault();
    });
    contents.on("render-process-gone", async (_event, details) => {
      if (details.reason === "clean-exit" || !live()) return;
      tab.loading = false;
      tab.status = "Page crashed";
      update();
      const r = await dialog.showMessageBox(this.win, {
        type: "warning",
        message: "This page stopped working.",
        detail: details.reason,
        buttons: ["Reload", "Cancel"],
      });
      if (r.response === 0 && live()) contents.reload();
    });
    contents.on("context-menu", (_event, params) => this.contextMenu(tab, params));
    contents.on("destroyed", () => this.removeTab(tab));
  }

  // Written into Chromium's own error document, so Back, Forward and Reload
  // keep treating it as the page that failed.
  showError(tab) {
    const { url, code, description } = tab.error;
    const host = urls.hostOf(url) || url;
    const reasons = {
      "-105": `${host} could not be found. Please check the name and try again.`,
      "-102": `The connection was refused when attempting to contact ${host}.`,
      "-118": `The operation timed out when attempting to contact ${host}.`,
      "-106": "Navigator is not connected to the Internet.",
      "-6": `The file ${url} cannot be found. Please check the location and try again.`,
    };
    const message = reasons[code] || (code <= -200 && code > -300
      ? `${host} did not present a security certificate that Navigator can trust, so the page was not opened.`
      : `Navigator could not open ${host}.`);
    const icon = fs.readFileSync(path.join(__dirname, "..", "assets", "modern", "alert-exclam.gif")).toString("base64");
    const script = `(() => {
      const d = document, b = d.body || d.documentElement.appendChild(d.createElement("body"));
      d.title = "Alert"; b.textContent = "";
      b.style.cssText = "margin:0;background:#c0c0c0;color:#000;font:13px Geneva,sans-serif";
      const box = d.createElement("div");
      box.style.cssText = "display:flex;gap:16px;max-width:520px;margin:72px auto;padding:20px;background:#c7d0d9;border:1px solid #000;box-shadow:inset 1px 1px #eef0f3,inset -1px -1px #86929e";
      const img = d.createElement("img"); img.src = "data:image/gif;base64,${icon}"; img.width = 46; img.height = 39;
      const text = d.createElement("div"), p = d.createElement("p"), small = d.createElement("p");
      p.style.cssText = "margin:4px 0 12px;line-height:1.5"; p.textContent = ${JSON.stringify(message)};
      small.style.cssText = "margin:0;color:#494f5d;font-size:11px"; small.textContent = ${JSON.stringify(`${description} (${code})`)};
      text.append(p, small); box.append(img, text); b.append(box);
    })()`;
    setTimeout(() => {
      if (!tab.contents.isDestroyed() && tab.error) tab.contents.executeJavaScript(script).catch(() => {});
    }, 50);
  }

  contextMenu(tab, p) {
    const { contents } = tab;
    const items = [];
    const group = (...entries) => {
      if (items.length) items.push({ type: "separator" });
      items.push(...entries);
    };
    if (p.linkURL) {
      group(
        { label: "Open Link in New Tab", click: () => this.addTab({ url: p.linkURL, activate: false, after: tab }) },
        { label: "Open Link in New Window", click: () => new NavigatorWindow({ url: p.linkURL }) },
        { label: "Save Link Target", click: () => contents.downloadURL(p.linkURL) },
        { label: "Copy Link Location", click: () => clipboard.writeText(p.linkURL) }
      );
    }
    if (p.mediaType === "image" && p.srcURL) {
      group(
        { label: "View Image", click: () => this.addTab({ url: p.srcURL, after: tab }) },
        { label: "Save Image", click: () => contents.downloadURL(p.srcURL) },
        { label: "Copy Image", click: () => contents.copyImageAt(p.x, p.y) },
        { label: "Copy Image Location", click: () => clipboard.writeText(p.srcURL) }
      );
    }
    if (p.misspelledWord) {
      const fixes = p.dictionarySuggestions.map((word) => ({ label: word, click: () => contents.replaceMisspelling(word) }));
      group(...(fixes.length ? fixes : [{ label: "No Suggestions", enabled: false }]));
    }
    if (p.isEditable) {
      group({ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "selectAll" });
    } else if (p.selectionText.trim()) {
      const text = p.selectionText.trim();
      const short = text.length > 24 ? text.slice(0, 24) + "..." : text;
      group(
        { role: "copy" },
        {
          label: `Search ${urls.engine(store.prefs.engine).name} for "${short.replace(/&/g, "&&")}"`,
          click: () => this.addTab({ url: urls.searchUrl(store.prefs.engine, text), after: tab }),
        }
      );
    }
    if (!p.linkURL && !p.isEditable && p.mediaType === "none") {
      group(
        { label: "Back", enabled: contents.navigationHistory.canGoBack(), click: () => contents.navigationHistory.goBack() },
        { label: "Forward", enabled: contents.navigationHistory.canGoForward(), click: () => contents.navigationHistory.goForward() },
        { label: "Reload", click: () => this.reload() },
        { label: "Stop", enabled: tab.loading, click: () => contents.stop() },
        { type: "separator" },
        { label: "Bookmark This Page", click: () => this.bookmark() },
        { label: "View Page Source", click: () => this.viewSource() }
      );
    }
    const extra = NavigatorWindow.extensionHost?.menuItems(contents, p) || [];
    if (extra.length) group(...extra);
    group({ label: "Inspect Element", click: () => contents.inspectElement(p.x, p.y) });
    Menu.buildFromTemplate(items).popup({ window: this.win });
  }

  // ---- commands ----

  bookmark() {
    const url = urls.displayUrl(this.contents?.getURL());
    if (url && url !== "about:blank") store.addBookmark(this.contents.getTitle(), url);
  }

  viewSource() {
    const url = this.contents?.getURL() || "";
    if (/^(https?|file):/.test(url)) this.addTab({ url: "view-source:" + url, after: this.active });
  }

  zoom(delta) {
    if (this.contents) this.contents.setZoomLevel(delta === 0 ? 0 : this.contents.getZoomLevel() + delta);
  }

  findText(text, forward = true, next = false) {
    if (!this.contents) return;
    this.find.text = text;
    if (text) {
      this.contents.findInPage(text, { forward, findNext: !next });
    } else {
      this.find.current = this.find.total = 0;
      this.contents.stopFindInPage("clearSelection");
      this.send();
    }
  }

  historyMenu(direction, x, y) {
    const nav = this.contents.navigationHistory;
    const entries = nav.getAllEntries();
    const here = nav.getActiveIndex();
    const items = entries
      .map((entry, index) => ({ entry, index }))
      .filter(({ index }) => direction === 0 || (direction < 0 ? index < here : index > here))
      .map(({ entry, index }) => ({
        label: (entry.title || urls.displayUrl(entry.url)).slice(0, 60).replace(/&/g, "&&"),
        type: direction === 0 ? "checkbox" : "normal",
        checked: index === here,
        click: () => nav.goToIndex(index),
      }));
    if (direction <= 0) items.reverse();
    if (items.length) this.menu(items, x, y);
  }

  menu(template, x, y) {
    Menu.buildFromTemplate(template).popup({ window: this.win, x: Math.round(x), y: Math.round(y) });
  }

  focusLocation() {
    if (this.shaded) this.toggleShade();
    this.win.webContents.focus();
    this.win.webContents.send("focus-location");
  }

  // Sent after the state that opens the panel, so the field exists by then.
  focusPanel() {
    this.win.webContents.focus();
    setImmediate(() => !this.win.isDestroyed() && this.win.webContents.send("focus-panel"));
  }

  focusPage() {
    this.hideSuggestions();
    if (this.contents && !this.contents.isDestroyed()) this.contents.focus();
  }

  async showSuggestions(text, rect, everything) {
    const items = everything ? store.suggest("") : store.suggest(text);
    if (text && !everything) {
      items.push({ search: true, url: urls.searchUrl(store.prefs.engine, text), title: `Search ${urls.engine(store.prefs.engine).name} for "${text}"` });
    }
    if (!items.length) {
      this.hideSuggestions();
      return [];
    }
    await this.suggestionsReady;
    if (this.win.isDestroyed()) return [];
    this.suggestions.webContents.send("suggestions", { items, selected: -1 });
    this.suggestions.setBounds({ x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: items.length * 20 + 2 });
    this.suggestions.setVisible(true);
    return items;
  }

  highlightSuggestion(selected) {
    this.suggestions.webContents.send("suggestions", { selected });
  }

  hideSuggestions() {
    if (!this.win.isDestroyed()) this.suggestions.setVisible(false);
  }

  // The Mac OS 8/9 collapse box: roll the window up into its title bar.
  toggleShade() {
    if (this.win.isFullScreen()) return;
    const bounds = this.win.getBounds();
    if (this.shaded) {
      const height = this.shaded;
      this.shaded = null;
      this.win.setResizable(true);
      this.win.setBounds({ ...bounds, height });
      this.win.setMinimumSize(this.min.width, this.min.height);
    } else {
      this.shaded = bounds.height;
      this.win.setMinimumSize(this.min.width, TITLEBAR_HEIGHT);
      this.win.setBounds({ ...bounds, height: TITLEBAR_HEIGHT });
      this.win.setResizable(false);
    }
    this.layout();
  }

  toggleZoom() {
    if (this.shaded) this.toggleShade();
    if (this.win.isMaximized()) this.win.unmaximize();
    else this.win.maximize();
  }

  grow(width, height) {
    if (this.shaded || this.win.isFullScreen()) return;
    this.win.setSize(Math.max(this.min.width, Math.round(width)), Math.max(this.min.height, Math.round(height)));
  }

  // ---- layout and state ----

  setInsets(insets) {
    this.insets = insets;
    this.layout();
  }

  layout() {
    if (this.win.isDestroyed()) return;
    const [width, height] = this.win.getContentSize();
    const { left, top, right, bottom } = this.insets;
    const full = this.fullscreenTab && this.fullscreenTab === this.active;
    const area = full
      ? { x: 0, y: 0, width, height }
      : { x: left, y: top, width: Math.max(0, width - left - right), height: Math.max(0, height - top - bottom) };
    for (const tab of this.tabs) {
      const visible = tab === this.active && !this.shaded;
      if (visible) tab.view.setBounds(area);
      tab.view.setVisible(visible);
    }
  }

  // Page events arrive in bursts; send the chrome one snapshot per turn.
  send() {
    if (this.sendQueued) return;
    this.sendQueued = true;
    setImmediate(() => {
      this.sendQueued = false;
      if (this.win.isDestroyed() || !this.active || this.active.contents.isDestroyed()) return;
      const state = this.snapshot();
      this.win.setTitle(state.title + " - Netscape");
      this.win.webContents.send("state", state);
      NavigatorWindow.onChange?.();
    });
  }

  snapshot() {
    const tab = this.active;
    const { contents } = tab;
    const real = tab.error?.url || tab.pending || contents.getURL();
    const url = real === "about:blank" ? "" : urls.displayUrl(real);
    const titleOf = (t) => {
      if (t.error) return urls.hostOf(t.error.url) || "Alert";
      const u = urls.displayUrl(t.pending || (t.contents.isDestroyed() ? "" : t.contents.getURL()));
      return t.title || (u && u !== "about:blank" ? u : "(Untitled)");
    };
    return {
      tabs: this.tabs.map((t) => ({ id: t.id, title: titleOf(t), favicon: t.favicon, loading: t.loading })),
      active: tab.id,
      url,
      title: titleOf(tab),
      favicon: tab.favicon,
      loading: tab.loading,
      progress: tab.progress,
      status: tab.hover || tab.status,
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      secure: !tab.error && !tab.pending && url.startsWith("https://"),
      find: this.find,
      popup: this.popup,
      prefs: store.prefs,
      engineName: urls.engine(store.prefs.engine).name,
      bookmarks: store.bookmarks,
      history: store.history.slice(0, 100),
      extensions: NavigatorWindow.extensionHost?.toolbar(contents.id) || [],
    };
  }
}

NavigatorWindow.onChange = null;
// Set by extension-host.js, which needs this class to exist first.
NavigatorWindow.extensionHost = null;

module.exports = { NavigatorWindow };
