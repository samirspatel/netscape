// Netscape Navigator for the Mac: Netscape 7 "Modern" chrome, Chromium pages.
const { app, dialog, ipcMain, nativeTheme, session } = require("electron");
const { applyPrivacySwitches, installPrivacyFilters, clearTransientBrowsingData } = require("./privacy");
const { installPermissions } = require("./permissions");
const { askLogin } = require("./dialogs");
const { NavigatorWindow } = require("./window");
const { refreshMenu, bookmarkItems, confirmClear, setDefaultBrowser } = require("./menu");
const downloads = require("./downloads");
const extensions = require("./extensions");
const extensionHost = require("./extension-host");
const store = require("./store");
const urls = require("./urls");

app.setName("Netscape Navigator");
applyPrivacySwitches();
// Sites such as Google refuse to sign in browsers that announce themselves as
// embedded, so drop the app and Electron tokens and keep the plain Chrome string.
app.userAgentFallback = app.userAgentFallback.replace(/\s(?:Electron|Netscape\s?Navigator|netscape-navigator)\/\S+/gi, "");

const pendingUrls = [];

function openUrl(url) {
  if (!app.isReady() || !store.data) {
    pendingUrls.push(url);
    return;
  }
  const win = NavigatorWindow.focused();
  if (!win) {
    new NavigatorWindow({ url });
    return;
  }
  win.addTab({ url });
  if (win.win.isMinimized()) win.win.restore();
  win.win.focus();
}

app.on("open-url", (event, url) => {
  event.preventDefault();
  openUrl(url);
});
app.on("open-file", (event, file) => {
  event.preventDefault();
  openUrl(urls.normalizeInput(file));
});

const PANELS = {
  search: "Search",
  bookmarks: "Bookmarks",
  history: "History",
  buddies: "Buddy List",
  shopping: "Shopping",
  channels: "Netscape Channels",
  media: "Movies & Music",
  maps: "Maps & Directions",
};

const commands = {
  ready: (w) => w.send(),
  insets: (w, insets) => w.setInsets(insets),
  back: (w) => w.contents.navigationHistory.canGoBack() && w.contents.navigationHistory.goBack(),
  forward: (w) => w.contents.navigationHistory.canGoForward() && w.contents.navigationHistory.goForward(),
  "back-menu": (w, x, y) => w.historyMenu(-1, x, y),
  "forward-menu": (w, x, y) => w.historyMenu(1, x, y),
  "history-menu": (w, x, y) => w.historyMenu(0, x, y),
  reload: (w, hard) => w.reload(Boolean(hard)),
  stop: (w) => w.contents.stop(),
  home: (w) => w.navigate(NavigatorWindow.homeUrl()),
  go: (w, text) => w.navigate(urls.normalizeInput(text, store.prefs.engine)),
  "go-tab": (w, text) => { w.addTab({ url: urls.normalizeInput(text, store.prefs.engine) }); w.focusPage(); },
  search: (w, text) => w.navigate(text ? urls.searchUrl(store.prefs.engine, text) : new URL(urls.engine(store.prefs.engine).url).origin + "/"),
  "new-tab": (w) => w.newTab(),
  "new-window": () => { new NavigatorWindow(); },
  "select-tab": (w, id) => { w.selectTab(w.tabs.find((t) => t.id === id)); w.focusPage(); },
  "close-tab": (w, id) => w.closeTab(id ? w.tabs.find((t) => t.id === id) : w.active),
  "move-tab": (w, id, index) => w.moveTab(id, index),
  "tab-menu": (w, id, x, y) => {
    const tab = w.tabs.find((t) => t.id === id);
    if (!tab) return;
    w.menu([
      { label: "New Tab", click: () => w.newTab() },
      { type: "separator" },
      { label: "Reload Tab", click: () => tab.contents.reload() },
      { label: tab.contents.isAudioMuted() ? "Unmute Tab" : "Mute Tab", click: () => tab.contents.setAudioMuted(!tab.contents.isAudioMuted()) },
      { type: "separator" },
      { label: "Close Other Tabs", enabled: w.tabs.length > 1, click: () => [...w.tabs].filter((t) => t !== tab).forEach((t) => w.closeTab(t)) },
      { label: "Close Tab", click: () => w.closeTab(tab) },
    ], x, y);
  },
  print: (w) => w.contents.print({}, () => {}),
  "print-menu": (w, x, y) => w.menu([
    { label: "Print...", click: () => w.contents.print({}, () => {}) },
    { label: "Save as PDF...", click: () => savePdf(w) },
  ], x, y),
  "bookmarks-menu": (w, x, y) => w.menu([
    { label: "Bookmark This Page", click: () => w.bookmark() },
    { type: "separator" },
    ...bookmarkItems(),
  ], x, y),
  "bookmark-item-menu": (w, url, x, y) => w.menu([
    { label: "Open in New Tab", click: () => w.addTab({ url: urls.normalizeInput(url) }) },
    { type: "separator" },
    { label: "Delete Bookmark", click: () => store.removeBookmark(url) },
  ], x, y),
  bookmark: (w) => w.bookmark(),
  source: (w) => w.viewSource(),
  "panels-menu": (w, x, y) => w.menu(Object.entries(PANELS).map(([key, name]) => ({
    label: name.replace(/&/g, "&&"),
    type: "checkbox",
    checked: !store.prefs.hiddenPanels.includes(key),
    click: () => {
      const hidden = new Set(store.prefs.hiddenPanels);
      if (hidden.has(key)) hidden.delete(key);
      else hidden.add(key);
      store.setPrefs({ hiddenPanels: [...hidden] });
    },
  })), x, y),
  panel: (_w, name) => PANELS[name] && store.setPrefs({ sidebarOpen: true, sidebarPanel: name }),
  layout: (_w, patch) => {
    const next = {};
    for (const key of ["sidebarOpen", "navbarOpen", "personalOpen"]) if (typeof patch[key] === "boolean") next[key] = patch[key];
    if (Number.isFinite(patch.sidebarWidth)) next.sidebarWidth = Math.round(Math.min(420, Math.max(140, patch.sidebarWidth)));
    store.setPrefs(next);
  },
  find: (w, text, forward, next) => w.findText(String(text || ""), forward !== false, Boolean(next)),
  "find-close": (w) => { w.findText(""); w.focusPage(); },
  suggest: (w, text, rect, everything) => w.showSuggestions(String(text || ""), rect, Boolean(everything)),
  "suggest-select": (w, index) => w.highlightSuggestion(index),
  "suggest-hide": (w) => w.hideSuggestions(),
  "suggest-pick": (w, url) => w.navigate(urls.normalizeInput(url, store.prefs.engine)),
  "focus-page": (w) => w.focusPage(),
  extension: (w, id, rect) => extensionHost.activate(w, id, rect, false),
  "extension-menu": (w, id, rect) => extensionHost.activate(w, id, rect, true),
  security: (w) => {
    const url = w.contents.getURL();
    const secure = url.startsWith("https://") && !w.active.error;
    dialog.showMessageBox(w.win, {
      type: "info",
      message: secure ? "This page is encrypted." : "This page is not encrypted.",
      detail: secure
        ? `Navigator checked the security certificate for ${urls.hostOf(url)}. Information you send to it cannot be read by others along the way.`
        : "Information sent to this page could be read by others along the way.",
    });
  },
  "win-close": (w) => w.win.close(),
  "win-zoom": (w) => w.toggleZoom(),
  "win-shade": (w) => w.toggleShade(),
  "win-grow": (w, width, height) => w.grow(width, height),
};

// Commands for the utility windows, which have no Navigator window of their own.
const utilities = {
  "downloads-list": () => downloads.list(),
  "downloads-command": (action, id) => downloads.command(action, id),
  "prefs-get": () => ({
    home: store.prefs.home,
    engine: store.prefs.engine,
    classicScrollbars: store.prefs.classicScrollbars,
    isDefault: app.isDefaultProtocolClient("https"),
    engines: Object.entries(urls.ENGINES).map(([key, value]) => ({ key, name: value.name })),
    current: urls.displayUrl(NavigatorWindow.focused()?.contents?.getURL() || ""),
  }),
  "prefs-set": (patch) => {
    const next = {};
    if (typeof patch.home === "string") next.home = patch.home.trim() || "about:";
    if (urls.ENGINES[patch.engine]) next.engine = patch.engine;
    store.setPrefs(next);
    if (typeof patch.classicScrollbars === "boolean") NavigatorWindow.setClassicScrollbars(patch.classicScrollbars);
  },
  "set-default-browser": () => setDefaultBrowser(),
  "clear-private-data": () => confirmClear(),
};

async function savePdf(w) {
  const name = (w.contents.getTitle() || "page").replace(/[/:]/g, "-") + ".pdf";
  const r = await dialog.showSaveDialog(w.win, { defaultPath: name });
  if (r.canceled) return;
  try {
    await require("fs").promises.writeFile(r.filePath, await w.contents.printToPDF({ printBackground: true }));
  } catch (err) {
    dialog.showMessageBox(w.win, { type: "warning", message: "The PDF could not be saved.", detail: String(err.message || err) });
  }
}

ipcMain.handle("command", (event, name, ...args) => {
  if (!urls.isInternal(event.senderFrame?.url)) return null;
  if (Object.hasOwn(utilities, name)) return utilities[name](...args);
  const win = NavigatorWindow.fromSender(event.sender);
  if (!win || !win.active || win.active.contents.isDestroyed() || !Object.hasOwn(commands, name)) return null;
  // Command results are only used by "suggest"; views and windows cannot be cloned.
  const result = commands[name](win, ...args);
  return name === "suggest" ? result : null;
});
extensions.registerIpc(ipcMain);

app.on("login", (event, contents, _details, authInfo, callback) => {
  event.preventDefault();
  askLogin(NavigatorWindow.ownerOf(contents)?.win, authInfo).then((answer) => {
    if (answer) callback(answer.username, answer.password);
    else callback();
  });
});

let quitting = false;
app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  if (downloads.active()) {
    const choice = dialog.showMessageBoxSync({
      type: "warning",
      message: "Downloads are still in progress.",
      detail: "Quitting now cancels them.",
      buttons: ["Quit", "Don't Quit"],
      defaultId: 1,
      cancelId: 1,
    });
    if (choice !== 0) return;
  }
  quitting = true;
  clearTransientBrowsingData()
    .catch((err) => console.error("Failed to clear cache on quit", err))
    .finally(() => app.quit());
});

app.whenReady().then(async () => {
  // Netscape 7 had one look. Keep dialogs and pages light to match it.
  nativeTheme.themeSource = "light";
  store.load();
  const ses = session.defaultSession;
  installPrivacyFilters(ses);
  installPermissions(ses);
  downloads.installDownloads(ses, (contents, status, starting) => {
    const win = NavigatorWindow.ownerOf(contents);
    const tab = win?.tabs.find((t) => t.contents === contents);
    if (!tab) return;
    // A tab that was only opened to start this download has nothing to show.
    if (starting && !contents.getURL() && win.tabs.length > 1) {
      setImmediate(() => win.closeTab(tab));
      return;
    }
    tab.status = status;
    win.send();
  });
  extensionHost.install(ses);
  try {
    await extensions.restoreExtensions();
    await extensions.installFromArgv();
  } catch (err) {
    console.error("Extension startup failed", err);
  }
  NavigatorWindow.onChange = refreshMenu;
  store.on("change", refreshMenu);
  refreshMenu();
  if (pendingUrls.length) pendingUrls.splice(0).forEach(openUrl);
  else new NavigatorWindow();
  app.on("activate", (_event, hasVisible) => {
    if (!hasVisible && !NavigatorWindow.all().length) new NavigatorWindow();
  });
});

// Mac apps stay open without windows.
app.on("window-all-closed", () => {});
