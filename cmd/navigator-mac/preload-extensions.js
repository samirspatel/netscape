const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("extensionsAPI", {
  list: () => ipcRenderer.invoke("extensions-list"),
  installFolder: () => ipcRenderer.invoke("extensions-install-folder"),
  installFile: () => ipcRenderer.invoke("extensions-install-file"),
  installSource: (text) => ipcRenderer.invoke("extensions-install-source", text),
  open: (id) => ipcRenderer.invoke("extensions-open", id),
  remove: (id) => ipcRenderer.invoke("extensions-remove", id),
});
