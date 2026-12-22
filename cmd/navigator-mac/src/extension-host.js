// Electron runs extension code but leaves out the parts of the Chrome API that
// belong to a browser: tabs, windows, context menus, toolbar buttons. The
// electron-chrome-extensions package supplies those; this file connects it to
// Navigator's windows and draws nothing itself.
const { dialog } = require("electron");
const path = require("path");
const { ElectronChromeExtensions } = require("electron-chrome-extensions");
const { NavigatorWindow } = require("./window");
const urls = require("./urls");

const icons = new Map();
let host = null;

function install(session) {
  host = new ElectronChromeExtensions({
    session,
    async createTab(details) {
      const url = details.url || urls.ABOUT_PAGE;
      const owner = NavigatorWindow.all().find((w) => w.win.id === details.windowId) || NavigatorWindow.focused();
      if (!owner || owner.popup) {
        const created = new NavigatorWindow({ url });
        return [created.contents, created.win];
      }
      const tab = owner.addTab({ url, activate: details.active !== false });
      return [tab.contents, owner.win];
    },
    selectTab(contents, win) {
      const owner = NavigatorWindow.ownerOf(contents);
      owner?.selectTab(owner.tabs.find((t) => t.contents === contents));
      if (!win.isFocused()) win.focus();
    },
    removeTab(contents) {
      const owner = NavigatorWindow.ownerOf(contents);
      owner?.closeTab(owner.tabs.find((t) => t.contents === contents));
    },
    async createWindow(details) {
      const [url] = [].concat(details.url || []);
      const { width, height } = details;
      return new NavigatorWindow({ url, popup: details.type === "popup", size: { width, height } }).win;
    },
    removeWindow(win) {
      // Also called to report a window that has already closed.
      if (!win.isDestroyed()) win.close();
    },
    async requestPermissions(extension, permissions) {
      const wanted = [...(permissions.permissions || []), ...(permissions.origins || [])].join(", ");
      const r = await dialog.showMessageBox({
        type: "question",
        message: `Give "${extension.name}" more access?`,
        detail: wanted,
        buttons: ["Allow", "Don't Allow"],
        defaultId: 1,
        cancelId: 1,
      });
      return r.response === 0;
    },
  });

  for (const type of ["frame", "service-worker"]) {
    session.registerPreloadScript({ id: "navigator-crx-" + type, type, filePath: path.join(__dirname, "preload-crx.js") });
  }

  // The package reports toolbar changes to renderers; stand in for one.
  actions().observers.add({
    isDestroyed: () => false,
    send: () => {
      icons.clear();
      for (const win of NavigatorWindow.all()) win.send();
    },
  });

  NavigatorWindow.extensionHost = {
    addTab: (contents, win) => host.addTab(contents, win),
    selectTab: (contents) => host.selectTab(contents),
    menuItems: (contents, params) => host.getContextMenuItems(contents, params),
    toolbar,
  };
}

function actions() {
  return host.api.browserAction;
}

// Icons go to the toolbar as data URLs. A crx:// address would be simpler, but
// web pages could load it too and learn which extensions are installed.
function icon(id, tabId) {
  const key = id + "|" + tabId;
  if (!icons.has(key)) {
    icons.set(key, "");
    const response = actions().handleCRXRequest({ url: `crx://extension-icon/${id}/32/2?tabId=${tabId}` });
    if (response.ok) {
      response.arrayBuffer().then((data) => {
        icons.set(key, "data:image/png;base64," + Buffer.from(data).toString("base64"));
        for (const win of NavigatorWindow.all()) win.send();
      });
    }
  }
  return icons.get(key);
}

function toolbar(tabId) {
  return actions().getState().actions.map(({ id, tabs, ...base }) => {
    const action = { ...base, ...tabs[tabId] };
    return { id, title: action.title || "", badge: action.text || "", color: action.color || "", icon: icon(id, tabId) };
  });
}

// A click on an extension's toolbar button, or a right click for its menu.
function activate(win, id, rect, menu) {
  if (!host.ctx.session.extensions.getExtension(id)) return;
  const details = { extensionId: id, tabId: win.contents.id, anchorRect: rect };
  if (menu) actions().activateContextMenu(details);
  else actions().activateClick(details);
}

module.exports = { install, activate };
