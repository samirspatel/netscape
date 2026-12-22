// Runs in extension pages and workers, after electron-chrome-extensions has
// filled in the missing chrome.* APIs. Chromium also offers those APIs as
// browser.*, a separate object that package does not touch, and many
// extensions (1Password, uBlock Origin Lite) only use that one.
const { contextBridge } = require("electron");

if (process.type === "service-worker" || location.protocol === "chrome-extension:") {
  contextBridge.executeInMainWorld({
    func: () => {
      const { chrome, browser } = globalThis;
      if (!chrome || !browser || chrome === browser) return;
      for (const name of Object.keys(chrome)) {
        try {
          Object.defineProperty(browser, name, { value: chrome[name], enumerable: true, configurable: true });
        } catch {
          // A few entries are fixed; Chromium's own version stays in place.
        }
      }
    },
  });
}
