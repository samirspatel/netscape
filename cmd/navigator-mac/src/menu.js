// The Netscape 7 menu bar. On a Mac it belongs at the top of the screen, just
// as it did on Mac OS 9, so this is the native application menu.
const { app, BrowserWindow, Menu, dialog } = require("electron");
const { NavigatorWindow } = require("./window");
const { showDialog } = require("./dialogs");
const { clearPrivateData } = require("./privacy");
const store = require("./store");
const urls = require("./urls");
const downloads = require("./downloads");
const extensions = require("./extensions");

const label = (text) => String(text || "").slice(0, 60).replace(/&/g, "&&");
const current = () => NavigatorWindow.focused();
const run = (fn) => () => {
  const win = current();
  if (win) fn(win);
};
// Menu commands still work after the last window is closed.
const go = (url) => () => {
  const win = current();
  if (win) win.navigate(url);
  else new NavigatorWindow({ url });
};

function showPreferences() {
  showDialog("prefs", { title: "Preferences", width: 460, height: 420, resizable: false });
}

function showAbout() {
  dialog.showMessageBox({
    message: "Netscape Navigator",
    detail:
      "Netscape 7 look for the Mac, with a current engine.\n\n" +
      `Chromium ${process.versions.chrome}\nElectron ${process.versions.electron}`,
  });
}

function setDefaultBrowser() {
  const ok = ["http", "https"].map((scheme) => app.setAsDefaultProtocolClient(scheme)).every(Boolean);
  if (!ok) {
    dialog.showMessageBox({
      type: "info",
      message: "Navigator could not be set as the default browser.",
      detail: "Choose it in System Settings > Desktop & Dock > Default web browser.",
    });
  }
}

async function confirmClear() {
  const r = await dialog.showMessageBox({
    type: "warning",
    message: "Clear all private data?",
    detail: "This removes history, cookies, cache and site data. You will be signed out of websites. Bookmarks, extensions and downloaded files are kept.",
    buttons: ["Clear", "Cancel"],
    defaultId: 1,
    cancelId: 1,
  });
  if (r.response !== 0) return;
  store.clearHistory();
  await clearPrivateData();
}

function bookmarkItems() {
  return store.bookmarks.map((b) => ({ label: label(b.title), click: go(urls.normalizeInput(b.url)) }));
}

function build() {
  const win = current();
  const tab = win?.active;
  const nav = tab && !tab.contents.isDestroyed() ? tab.contents.navigationHistory : null;
  const prefs = store.prefs;
  const has = Boolean(win);

  const goHistory = nav
    ? nav.getAllEntries().map((entry, index) => ({
        label: label(entry.title || urls.displayUrl(entry.url)),
        type: "checkbox",
        checked: index === nav.getActiveIndex(),
        click: () => nav.goToIndex(index),
      })).reverse().slice(0, 15)
    : [];

  const template = [
    {
      label: app.name,
      submenu: [
        { label: "About Netscape Navigator", click: showAbout },
        { type: "separator" },
        { label: "Preferences...", accelerator: "Cmd+,", click: showPreferences },
        { label: "Set as Default Browser", click: setDefaultBrowser },
        { type: "separator" },
        { role: "services" },
        { type: "separator" },
        { role: "hide" },
        { role: "hideOthers" },
        { role: "unhide" },
        { type: "separator" },
        { role: "quit" },
      ],
    },
    {
      label: "File",
      submenu: [
        { label: "New Navigator Window", accelerator: "Cmd+N", click: () => new NavigatorWindow() },
        { label: "New Navigator Tab", accelerator: "Cmd+T", click: () => (current() ? current().newTab() : new NavigatorWindow()) },
        { type: "separator" },
        { label: "Open Web Location...", accelerator: "Cmd+L", enabled: has, click: run((w) => w.focusLocation()) },
        {
          label: "Open File...",
          accelerator: "Cmd+O",
          click: async () => {
            const r = await dialog.showOpenDialog({ properties: ["openFile"] });
            if (!r.canceled && r.filePaths[0]) go(urls.normalizeInput(r.filePaths[0]))();
          },
        },
        { type: "separator" },
        {
          label: "Save Page As...",
          accelerator: "Cmd+S",
          enabled: has,
          click: run(async (w) => {
            const name = (w.contents.getTitle() || "page").replace(/[/:]/g, "-") + ".html";
            const r = await dialog.showSaveDialog(w.win, { defaultPath: name });
            if (r.canceled) return;
            try {
              await w.contents.savePage(r.filePath, "HTMLComplete");
            } catch (err) {
              dialog.showMessageBox(w.win, { type: "warning", message: "The page could not be saved.", detail: String(err.message || err) });
            }
          }),
        },
        { label: "Print...", accelerator: "Cmd+P", enabled: has, click: run((w) => w.contents.print({}, () => {})) },
        { type: "separator" },
        { label: "Close Tab", accelerator: "Cmd+W", click: () => {
          const w = current();
          const focused = BrowserWindow.getFocusedWindow();
          if (w && focused === w.win) w.closeTab();
          else focused?.close();
        } },
        { label: "Close Window", accelerator: "Cmd+Shift+W", enabled: has, click: run((w) => w.win.close()) },
      ],
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" },
        { role: "redo" },
        { type: "separator" },
        { role: "cut" },
        { role: "copy" },
        { role: "paste" },
        { role: "pasteAndMatchStyle" },
        { role: "delete" },
        { role: "selectAll" },
        { type: "separator" },
        { label: "Find in This Page...", accelerator: "Cmd+F", enabled: has, click: run((w) => { w.win.webContents.focus(); w.win.webContents.send("show-find"); }) },
        { label: "Find Again", accelerator: "Cmd+G", enabled: has, click: run((w) => w.findText(w.find.text, true, true)) },
        { label: "Find Previous", accelerator: "Cmd+Shift+G", enabled: has, click: run((w) => w.findText(w.find.text, false, true)) },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Show/Hide",
          submenu: [
            { label: "Navigation Toolbar", type: "checkbox", checked: prefs.navbarOpen, click: () => store.setPrefs({ navbarOpen: !store.prefs.navbarOpen }) },
            { label: "Personal Toolbar", type: "checkbox", checked: prefs.personalOpen, click: () => store.setPrefs({ personalOpen: !store.prefs.personalOpen }) },
            { label: "My Sidebar", type: "checkbox", accelerator: "F9", checked: prefs.sidebarOpen, click: () => store.setPrefs({ sidebarOpen: !store.prefs.sidebarOpen }) },
          ],
        },
        { label: "Classic Scrollbars", type: "checkbox", checked: prefs.classicScrollbars, click: () => NavigatorWindow.setClassicScrollbars(!store.prefs.classicScrollbars) },
        { type: "separator" },
        { label: "Stop", accelerator: "Cmd+.", enabled: Boolean(tab?.loading), click: run((w) => w.contents.stop()) },
        { label: "Reload", accelerator: "Cmd+R", enabled: has, click: run((w) => w.reload()) },
        { label: "Reload Without Cache", accelerator: "Cmd+Shift+R", enabled: has, click: run((w) => w.reload(true)) },
        { type: "separator" },
        { label: "Zoom In", accelerator: "Cmd+=", enabled: has, click: run((w) => w.zoom(0.5)) },
        { label: "Zoom Out", accelerator: "Cmd+-", enabled: has, click: run((w) => w.zoom(-0.5)) },
        { label: "Actual Size", accelerator: "Cmd+0", enabled: has, click: run((w) => w.zoom(0)) },
        { type: "separator" },
        { label: "Page Source", accelerator: "Cmd+U", enabled: has, click: run((w) => w.viewSource()) },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Go",
      submenu: [
        { label: "Back", accelerator: "Cmd+[", enabled: Boolean(nav?.canGoBack()), click: run((w) => w.contents.navigationHistory.goBack()) },
        { label: "Forward", accelerator: "Cmd+]", enabled: Boolean(nav?.canGoForward()), click: run((w) => w.contents.navigationHistory.goForward()) },
        { label: "Home", accelerator: "Cmd+Shift+H", click: () => go(NavigatorWindow.homeUrl())() },
        { type: "separator" },
        { label: "History", accelerator: "Cmd+Y", click: () => store.setPrefs({ sidebarOpen: true, sidebarPanel: "history" }) },
        ...(goHistory.length ? [{ type: "separator" }, ...goHistory] : []),
      ],
    },
    {
      label: "Bookmarks",
      submenu: [
        { label: "Bookmark This Page", accelerator: "Cmd+D", enabled: has, click: run((w) => w.bookmark()) },
        { label: "Manage Bookmarks", accelerator: "Cmd+B", click: () => store.setPrefs({ sidebarOpen: true, sidebarPanel: "bookmarks" }) },
        { type: "separator" },
        ...bookmarkItems(),
      ],
    },
    {
      label: "Tools",
      submenu: [
        { label: "Search the Web", accelerator: "Cmd+K", click: () => {
          store.setPrefs({ sidebarOpen: true, sidebarPanel: "search" });
          current()?.focusPanel();
        } },
        { label: "Download Manager", accelerator: "Cmd+Shift+J", click: () => downloads.show() },
        { label: "Extensions...", accelerator: "Cmd+Shift+E", click: () => extensions.showManager(current()?.win) },
        { type: "separator" },
        { label: "Clear Private Data...", accelerator: "Cmd+Shift+Backspace", click: confirmClear },
        { type: "separator" },
        { label: "Web Developer Tools", accelerator: "Alt+Cmd+I", enabled: has, click: run((w) => w.contents.toggleDevTools()) },
      ],
    },
    {
      role: "window",
      submenu: [
        // The built-in role does nothing for a window without a system title bar.
        { label: "Minimize", accelerator: "Cmd+M", click: () => BrowserWindow.getFocusedWindow()?.minimize() },
        { label: "Collapse Window", accelerator: "Alt+Cmd+M", enabled: has, click: run((w) => w.toggleShade()) },
        { label: "Zoom", enabled: has, click: run((w) => w.toggleZoom()) },
        { type: "separator" },
        { label: "Next Tab", accelerator: "Ctrl+Tab", enabled: has, click: run((w) => w.stepTab(1)) },
        { label: "Previous Tab", accelerator: "Ctrl+Shift+Tab", enabled: has, click: run((w) => w.stepTab(-1)) },
        ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
          label: "Tab " + n,
          accelerator: "Cmd+" + n,
          visible: false,
          acceleratorWorksWhenHidden: true,
          click: run((w) => w.selectTab(n === 9 ? w.tabs[w.tabs.length - 1] : w.tabs[n - 1])),
        })),
        { type: "separator" },
        { role: "front" },
      ],
    },
    {
      role: "help",
      submenu: [{ label: "About Netscape Navigator", click: showAbout }],
    },
  ];
  return Menu.buildFromTemplate(template);
}

let timer = null;
let lastKey = "";

// Rebuilding a menu closes it if it is open, so only do it when it would differ.
function refreshMenu() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    const win = current();
    const tab = win?.active;
    const alive = tab && !tab.contents.isDestroyed();
    const nav = alive ? tab.contents.navigationHistory : null;
    const { bounds, ...prefs } = store.prefs;
    const key = JSON.stringify([
      Boolean(win), tab?.id, tab?.loading, prefs, store.bookmarks,
      nav && [nav.getActiveIndex(), nav.getAllEntries().map((e) => e.title || e.url)],
    ]);
    if (key === lastKey) return;
    lastKey = key;
    Menu.setApplicationMenu(build());
  }, 120);
}

module.exports = { refreshMenu, bookmarkItems, confirmClear, setDefaultBrowser };
