// Small Navigator-styled utility windows: preferences, downloads, sign-in.
const { BrowserWindow } = require("electron");
const path = require("path");
const { UI_DIR } = require("./urls");

const open = new Map();

function showDialog(name, options = {}, query = {}) {
  const existing = open.get(name);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return existing;
  }
  const win = new BrowserWindow({
    width: 480,
    height: 380,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    backgroundColor: "#c7d0d9",
    show: false,
    ...options,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.webContents.once("did-finish-load", () => win.show());
  win.loadFile(path.join(UI_DIR, name + ".html"), { query });
  open.set(name, win);
  win.on("closed", () => open.delete(name));
  return win;
}

// HTTP basic/proxy authentication. Electron cancels these unless the app asks.
function askLogin(parent, authInfo) {
  return new Promise((resolve) => {
    let answer = null;
    const win = new BrowserWindow({
      parent: parent || undefined,
      modal: Boolean(parent),
      width: 400,
      height: 232,
      resizable: false,
      minimizable: false,
      maximizable: false,
      backgroundColor: "#c7d0d9",
      title: "Sign In",
      webPreferences: {
        preload: path.join(__dirname, "preload.js"),
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });
    win.webContents.ipc.handle("auth-answer", (_event, value) => {
      answer = value;
      win.close();
    });
    win.loadFile(path.join(UI_DIR, "auth.html"), {
      query: { host: authInfo.host + (authInfo.port ? ":" + authInfo.port : ""), realm: authInfo.realm || "" },
    });
    win.on("closed", () => resolve(answer));
  });
}

function broadcast(channel, payload) {
  for (const win of open.values()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

module.exports = { showDialog, askLogin, broadcast };
