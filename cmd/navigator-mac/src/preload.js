const { contextBridge, ipcRenderer } = require("electron");

const CHANNELS = new Set(["state", "focus-location", "focus-panel", "show-find", "suggestions", "downloads", "window-focus"]);

// Only Navigator's own pages get this preload; web pages run without one.
contextBridge.exposeInMainWorld("navigatorAPI", {
  command: (name, ...args) => ipcRenderer.invoke("command", name, ...args),
  answerLogin: (value) => ipcRenderer.invoke("auth-answer", value),
  on: (channel, callback) => {
    if (CHANNELS.has(channel)) ipcRenderer.on(channel, (_event, payload) => callback(payload));
  },
});
