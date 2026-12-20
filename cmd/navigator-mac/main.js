// Netscape Navigator Mac frontend. Chromium (via Electron) renders pages;
// chrome UI, toolbar art, and the throbber come from the original tree.
const {
  app,
  BrowserWindow,
  WebContentsView,
  Menu,
  ipcMain,
  dialog,
  shell,
  nativeImage,
} = require("electron");
const path = require("path");
const fs = require("fs");
const { applyPrivacySwitches, installPrivacyFilters, clearTransientBrowsingData } = require("./privacy");
const extensions = require("./extensions");

// Persistent default session is required so unpacked extensions and site logins survive relaunch.
applyPrivacySwitches();

const TOP_CHROME = 267;
const STATUS_CHROME = 42;
const PAGE_INSET = 10;
const WIN95_SCROLLBARS = `
::-webkit-scrollbar { width: 16px; height: 16px; }
::-webkit-scrollbar-track { background: #c0c0c0; }
::-webkit-scrollbar-thumb {
  background: #c0c0c0;
  border-top: 1px solid #fff;
  border-left: 1px solid #fff;
  border-right: 1px solid #808080;
  border-bottom: 1px solid #808080;
}
::-webkit-scrollbar-button { background: #c0c0c0; }
::-webkit-scrollbar-corner { background: #c0c0c0; }
`;
const HOME_URL = pathToFileUrl(path.join(__dirname, "start.html"));
const GUIDE_URL = pathToFileUrl(path.join(__dirname, "guide.html"));
const SEARCH_URL = "https://www.google.com/";

const windows = new Map();

function pathToFileUrl(filePath) {
  return "file://" + filePath.split(path.sep).map(encodeURIComponent).join("/");
}

function assetPath(...parts) {
  return path.join(__dirname, "assets", ...parts);
}

function normalizeInput(raw) {
  const text = String(raw || "").trim();
  if (!text) return HOME_URL;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(text)) return text;
  if (text.startsWith("localhost") || /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/|$)/.test(text)) {
    return "http://" + text;
  }
  if (text.includes(" ") || !text.includes(".")) {
    return "https://www.google.com/search?q=" + encodeURIComponent(text);
  }
  return "https://" + text;
}

function isSecureUrl(url) {
  return typeof url === "string" && url.startsWith("https://");
}

function createNavigatorWindow(startUrl) {
  const win = new BrowserWindow({
    width: 1096,
    height: 1020,
    minWidth: 1096,
    minHeight: 420,
    title: "Netscape",
    backgroundColor: "#c0c0c0",
    frame: false,
    icon: assetPath("Navigator.icns"),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  const pageView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      javascript: true,
    },
  });

  win.contentView.addChildView(pageView);
  win.setContentSize(1096, 1020);
  win.loadFile(path.join(__dirname, "chrome.html"));

  const state = {
    win,
    pageView,
    imagesEnabled: true,
    findOpen: false,
  };
  windows.set(win.id, state);

  const layout = () => {
    if (win.isDestroyed()) return;
    const [width, height] = win.getContentSize();
    const findOffset = state.findOpen ? 36 : 0;
    const inset = PAGE_INSET;
    pageView.setBounds({
      x: inset,
      y: TOP_CHROME + findOffset,
      width: Math.max(0, width - inset * 2),
      height: Math.max(0, height - TOP_CHROME - STATUS_CHROME - findOffset),
    });
  };

  const sendState = (extra = {}) => {
    if (win.isDestroyed()) return;
    const contents = pageView.webContents;
    const url = contents.getURL() || "";
    const payload = {
      url,
      title: contents.getTitle() || "Netscape",
      loading: contents.isLoading(),
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
      secure: isSecureUrl(url),
      imagesEnabled: state.imagesEnabled,
      status: extra.status || (contents.isLoading() ? "Loading..." : "Document: Done"),
      ...extra,
    };
    win.setTitle(payload.title ? "Netscape: " + payload.title : "Netscape");
    win.webContents.send("nav-state", payload);
  };

  const applyImagePolicy = async () => {
    const contents = pageView.webContents;
    if (state.imagesEnabled) {
      await contents.removeInsertedCSS?.(state.imageCssKey).catch(() => {});
      state.imageCssKey = null;
    } else {
      state.imageCssKey = await contents.insertCSS(
        "img, picture, video, svg image { visibility: hidden !important; }"
      );
    }
  };

  const navigate = (url) => {
    pageView.webContents.loadURL(url).catch((err) => {
      sendState({ status: "Failed: " + err.message, loading: false });
    });
  };

  layout();
  win.on("resize", layout);
  win.on("enter-full-screen", layout);
  win.on("leave-full-screen", layout);

  const contents = pageView.webContents;
  contents.setWindowOpenHandler(({ url }) => {
    createNavigatorWindow(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, url) => {
    if (url.startsWith("mailto:") || url.startsWith("news:")) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });
  contents.on("did-start-loading", () => sendState({ status: "Connect: Looking up host...", loading: true }));
  contents.on("did-stop-loading", () => {
    const url = contents.getURL() || "";
    const applyChrome = url.includes("/start.html")
      ? Promise.resolve()
      : contents.insertCSS(WIN95_SCROLLBARS).catch(() => {});
    Promise.all([applyImagePolicy(), applyChrome]).finally(() =>
      sendState({ loading: false, status: "Document: Done" })
    );
  });
  contents.on("did-navigate", () => sendState());
  contents.on("did-navigate-in-page", () => sendState());
  contents.on("page-title-updated", () => sendState());
  contents.on("did-fail-load", (_e, code, desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return;
    sendState({ loading: false, status: "Failed: " + desc + " (" + url + ")" });
  });
  contents.on("update-target-url", (_e, url) => {
    sendState({ status: url || (contents.isLoading() ? "Loading..." : "Document: Done") });
  });

  contents.session.on("will-download", (_event, item) => {
    sendState({ status: "Saving " + item.getFilename() + "..." });
    item.once("done", (_e, status) => {
      sendState({ status: status === "completed" ? "Document: Done" : "Download " + status });
    });
  });

  win.webContents.on("did-finish-load", () => {
    layout();
    sendState();
  });

  win.on("closed", () => {
    windows.delete(win.id);
  });

  state.layout = layout;
  state.sendState = sendState;
  state.navigate = navigate;
  state.applyImagePolicy = applyImagePolicy;

  navigate(startUrl || HOME_URL);
  return state;
}

function focusedState() {
  const win = BrowserWindow.getFocusedWindow();
  if (win && windows.has(win.id)) return windows.get(win.id);
  const first = windows.values().next();
  return first.done ? null : first.value;
}

function buildMenu() {
  const isMac = process.platform === "darwin";
  const template = [
    ...(isMac
      ? [{
          label: app.name,
          submenu: [
            { role: "about" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" },
          ],
        }]
      : []),
    {
      label: "File",
      submenu: [
        {
          label: "New Navigator Window",
          accelerator: "CmdOrCtrl+N",
          click: () => createNavigatorWindow(HOME_URL),
        },
        {
          label: "Open Location...",
          accelerator: "CmdOrCtrl+L",
          click: () => focusedState()?.win.webContents.send("focus-location"),
        },
        {
          label: "Open File...",
          accelerator: "CmdOrCtrl+O",
          click: async () => {
            const state = focusedState();
            if (!state) return;
            const result = await dialog.showOpenDialog(state.win, {
              properties: ["openFile"],
              filters: [{ name: "HTML", extensions: ["html", "htm"] }, { name: "All", extensions: ["*"] }],
            });
            if (!result.canceled && result.filePaths[0]) {
              state.navigate(pathToFileUrl(result.filePaths[0]));
            }
          },
        },
        { type: "separator" },
        {
          label: "Print...",
          accelerator: "CmdOrCtrl+P",
          click: () => focusedState()?.pageView.webContents.print({}),
        },
        { type: "separator" },
        isMac ? { role: "close" } : { role: "quit" },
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
        { role: "selectAll" },
        { type: "separator" },
        {
          label: "Find in Page...",
          accelerator: "CmdOrCtrl+F",
          click: () => focusedState()?.win.webContents.send("show-find"),
        },
      ],
    },
    {
      label: "View",
      submenu: [
        {
          label: "Reload",
          accelerator: "CmdOrCtrl+R",
          click: () => focusedState()?.pageView.webContents.reload(),
        },
        {
          label: "Stop",
          accelerator: "CmdOrCtrl+.",
          click: () => focusedState()?.pageView.webContents.stop(),
        },
        { type: "separator" },
        {
          label: "Actual Size",
          accelerator: "CmdOrCtrl+0",
          click: () => focusedState()?.pageView.webContents.setZoomLevel(0),
        },
        {
          label: "Zoom In",
          accelerator: "CmdOrCtrl+=",
          click: () => {
            const c = focusedState()?.pageView.webContents;
            if (c) c.setZoomLevel(c.getZoomLevel() + 0.5);
          },
        },
        {
          label: "Zoom Out",
          accelerator: "CmdOrCtrl+-",
          click: () => {
            const c = focusedState()?.pageView.webContents;
            if (c) c.setZoomLevel(c.getZoomLevel() - 0.5);
          },
        },
        { type: "separator" },
        { role: "togglefullscreen" },
        { role: "toggleDevTools" },
      ],
    },
    {
      label: "Go",
      submenu: [
        {
          label: "Back",
          accelerator: "CmdOrCtrl+[",
          click: () => {
            const c = focusedState()?.pageView.webContents;
            if (c?.navigationHistory.canGoBack()) c.navigationHistory.goBack();
          },
        },
        {
          label: "Forward",
          accelerator: "CmdOrCtrl+]",
          click: () => {
            const c = focusedState()?.pageView.webContents;
            if (c?.navigationHistory.canGoForward()) c.navigationHistory.goForward();
          },
        },
        {
          label: "Home",
          accelerator: "CmdOrCtrl+Shift+H",
          click: () => focusedState()?.navigate(HOME_URL),
        },
        { type: "separator" },
        {
          label: "Search",
          click: () => focusedState()?.navigate(SEARCH_URL),
        },
        {
          label: "Guide",
          click: () => focusedState()?.navigate(GUIDE_URL),
        },
      ],
    },
    {
      label: "Communicator",
      submenu: [
        { label: "Netscape Home", click: () => focusedState()?.navigate(HOME_URL) },
        { label: "Guide", click: () => focusedState()?.navigate(GUIDE_URL) },
        { type: "separator" },
        { label: "Wikipedia", click: () => focusedState()?.navigate("https://www.wikipedia.org/") },
        { label: "Example Domain", click: () => focusedState()?.navigate("https://example.com/") },
      ],
    },
    {
      label: "Extensions",
      submenu: [
        {
          label: "Install Extension...",
          click: () => extensions.showManager(focusedState()?.win),
        },
        {
          label: "Extensions...",
          accelerator: "CmdOrCtrl+Shift+E",
          click: () => extensions.showManager(focusedState()?.win),
        },
      ],
    },
    {
      label: "Help",
      submenu: [
        {
          label: "About Netscape Navigator",
          click: () => {
            dialog.showMessageBox({
              type: "info",
              title: "About Netscape Navigator",
              message: "Netscape Navigator",
              detail:
                "Navigator chrome and throbber from the 1998 Netscape tree.\n" +
                "Pages render with Chromium " + process.versions.chrome + ".\n" +
                "Electron " + process.versions.electron + ".",
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

ipcMain.handle("nav-command", async (event, name, payload) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  const state = win ? windows.get(win.id) : focusedState();
  if (!state) return null;
  const contents = state.pageView.webContents;

  switch (name) {
    case "back":
      if (contents.navigationHistory.canGoBack()) contents.navigationHistory.goBack();
      break;
    case "forward":
      if (contents.navigationHistory.canGoForward()) contents.navigationHistory.goForward();
      break;
    case "reload":
      contents.reload();
      break;
    case "stop":
      contents.stop();
      break;
    case "home":
      state.navigate(HOME_URL);
      break;
    case "search":
      state.navigate(SEARCH_URL);
      break;
    case "guide":
    case "netscape":
      state.navigate(HOME_URL);
      break;
    case "bookmarks":
      state.navigate(GUIDE_URL);
      break;
    case "aim":
    case "contact":
    case "people":
      state.navigate(GUIDE_URL);
      break;
    case "webmail":
      state.navigate("https://mail.google.com/");
      break;
    case "yellowpages":
      state.navigate(SEARCH_URL);
      break;
    case "download":
      state.navigate("https://www.google.com/search?q=netscape+navigator");
      break;
    case "new-window":
      createNavigatorWindow(HOME_URL);
      break;
    case "about":
      dialog.showMessageBox(state.win, {
        type: "info",
        title: "About Netscape",
        message: "Netscape Navigator",
        detail: "Navigator 4 chrome with the N and stars throbber.\nPages render with Chromium.",
      });
      break;
    case "win-minimize":
      state.win.minimize();
      break;
    case "win-maximize":
      if (state.win.isMaximized()) state.win.unmaximize();
      else state.win.maximize();
      break;
    case "win-close":
      state.win.close();
      break;
    case "print":
      contents.print({});
      break;
    case "images":
      state.imagesEnabled = !state.imagesEnabled;
      await state.applyImagePolicy();
      contents.reload();
      break;
    case "security": {
      const url = contents.getURL();
      dialog.showMessageBox(state.win, {
        type: "info",
        title: "Security Information",
        message: isSecureUrl(url) ? "This page is encrypted." : "This page is not encrypted.",
        detail: url || "(no location)",
      });
      break;
    }
    case "go":
      state.navigate(normalizeInput(payload));
      break;
    case "find":
      if (payload) contents.findInPage(String(payload));
      else contents.stopFindInPage("clearSelection");
      break;
    case "find-close":
      contents.stopFindInPage("clearSelection");
      state.findOpen = false;
      state.layout();
      break;
    case "find-open":
      state.findOpen = true;
      state.layout();
      break;
    case "ready":
      state.layout();
      state.sendState();
      break;
    case "install-extension":
    case "extensions":
      extensions.showManager(state.win);
      break;
    default:
      break;
  }
  state.sendState();
  return true;
});

app.setName("Netscape Navigator");
extensions.registerIpc(ipcMain);

let quitting = false;
app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  for (const state of windows.values()) {
    try {
      state.pageView.webContents.navigationHistory.clear();
    } catch {
      // History clear is best-effort; cookies stay so logins and extensions keep working.
    }
  }
  clearTransientBrowsingData()
    .catch((err) => console.error("Failed to clear cache on quit", err))
    .finally(() => app.quit());
});

app.whenReady().then(async () => {
  if (process.platform === "darwin" && fs.existsSync(assetPath("Navigator.icns"))) {
    app.dock.setIcon(nativeImage.createFromPath(assetPath("Navigator.icns")));
  }
  app.setAboutPanelOptions({
    applicationName: "Netscape Navigator",
    applicationVersion: "4.08",
    version: process.versions.chrome,
    copyright: "Netscape Communications Corporation",
  });
  installPrivacyFilters();
  try {
    await extensions.restoreExtensions();
    await extensions.installFromArgv();
  } catch (err) {
    console.error("Extension startup failed", err);
  }
  buildMenu();
  createNavigatorWindow(HOME_URL);
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createNavigatorWindow(HOME_URL);
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
