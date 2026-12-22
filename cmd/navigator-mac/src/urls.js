// Internal pages live on disk; people only ever see their about: names.
const path = require("path");
const { pathToFileURL } = require("url");

const UI_DIR = path.join(__dirname, "..", "ui");
const UI_BASE = pathToFileURL(UI_DIR + path.sep).href;
const ABOUT_PAGE = UI_BASE + "about.html";

const ENGINES = {
  google: { name: "Google", url: "https://www.google.com/search?q=" },
  duckduckgo: { name: "DuckDuckGo", url: "https://duckduckgo.com/?q=" },
  bing: { name: "Bing", url: "https://www.bing.com/search?q=" },
};

const WEB_SCHEMES = new Set([
  "http:", "https:", "file:", "about:", "data:", "blob:",
  "view-source:", "chrome-extension:", "devtools:", "javascript:", "chrome-error:",
]);

function engine(key) {
  return ENGINES[key] || ENGINES.google;
}

function searchUrl(key, text) {
  return engine(key).url + encodeURIComponent(text);
}

function schemeOf(url) {
  const match = /^([a-z][a-z0-9+.-]*:)/i.exec(String(url || ""));
  return match ? match[1].toLowerCase() : "";
}

// Turn whatever was typed in the location field into something loadable.
function normalizeInput(raw, engineKey) {
  const text = String(raw || "").trim();
  if (!text || /^about:?$/i.test(text)) return ABOUT_PAGE;
  if (text.startsWith("/")) return pathToFileURL(text).href;
  const hostLike = /^(localhost|\[[0-9a-f:]+\]|\d{1,3}(\.\d{1,3}){3}|[^\s/?#:@]+\.[^\s/?#:@]+)(:\d+)?([/?#].*)?$/i;
  if (/^localhost(:\d+)?([/?#]|$)/i.test(text) || /^(\d{1,3}(\.\d{1,3}){3}|\[[0-9a-f:]+\])(:\d+)?([/?#]|$)/i.test(text)) {
    return "http://" + text;
  }
  const scheme = schemeOf(text);
  if (scheme && WEB_SCHEMES.has(scheme) && scheme !== "javascript:") return text;
  if (scheme && /^(mailto|tel|sms|facetime|news):$/.test(scheme)) return text;
  if (!/\s/.test(text) && hostLike.test(text)) return "https://" + text;
  return searchUrl(engineKey, text);
}

function displayUrl(url) {
  if (!url) return "";
  if (url.startsWith(ABOUT_PAGE)) return "about:";
  return url;
}

function isInternal(url) {
  return typeof url === "string" && url.startsWith(UI_BASE);
}

function isExternalScheme(url) {
  const scheme = schemeOf(url);
  return Boolean(scheme) && !WEB_SCHEMES.has(scheme);
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return "";
  }
}

module.exports = {
  UI_DIR, UI_BASE, ABOUT_PAGE, ENGINES,
  engine, searchUrl, normalizeInput, displayUrl, isInternal, isExternalScheme, hostOf,
};
