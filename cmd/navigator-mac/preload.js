const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("navigatorAPI", {
  command: (name, payload) => ipcRenderer.invoke("nav-command", name, payload),
  onState: (callback) => {
    ipcRenderer.on("nav-state", (_event, state) => callback(state));
  },
  onFocusLocation: (callback) => {
    ipcRenderer.on("focus-location", () => callback());
  },
  onFind: (callback) => {
    ipcRenderer.on("show-find", () => callback());
  },
});
