// Preferences and bookmarks persist in the profile. History is held in memory
// only, so it is gone when Navigator quits.
const { app } = require("electron");
const { EventEmitter } = require("events");
const fs = require("fs");
const path = require("path");

const DEFAULTS = {
  prefs: {
    home: "about:",
    engine: "google",
    sidebarOpen: true,
    sidebarWidth: 176,
    sidebarPanel: "search",
    hiddenPanels: [],
    navbarOpen: true,
    personalOpen: true,
    classicScrollbars: true,
    bounds: null,
  },
  bookmarks: [
    { title: "Google", url: "https://www.google.com/" },
    { title: "Wikipedia", url: "https://www.wikipedia.org/" },
    { title: "Internet Archive", url: "https://archive.org/" },
    { title: "Hacker News", url: "https://news.ycombinator.com/" },
  ],
};

class Store extends EventEmitter {
  constructor() {
    super();
    this.setMaxListeners(0);
    this.history = [];
    this.data = null;
  }

  get file() {
    return path.join(app.getPath("userData"), "navigator.json");
  }

  load() {
    let saved = {};
    try {
      saved = JSON.parse(fs.readFileSync(this.file, "utf8"));
    } catch {
      // First launch, or an unreadable file: start from defaults.
    }
    this.data = {
      prefs: { ...DEFAULTS.prefs, ...(saved.prefs || {}) },
      bookmarks: Array.isArray(saved.bookmarks) ? saved.bookmarks : [...DEFAULTS.bookmarks],
    };
  }

  save() {
    const tmp = this.file + ".tmp";
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }

  get prefs() {
    return this.data.prefs;
  }

  get bookmarks() {
    return this.data.bookmarks;
  }

  setPrefs(patch) {
    Object.assign(this.data.prefs, patch);
    this.save();
    this.emit("change", "prefs");
  }

  isBookmarked(url) {
    return this.bookmarks.some((b) => b.url === url);
  }

  addBookmark(title, url) {
    if (!url || this.isBookmarked(url)) return;
    this.bookmarks.push({ title: title || url, url });
    this.save();
    this.emit("change", "bookmarks");
  }

  removeBookmark(url) {
    this.data.bookmarks = this.bookmarks.filter((b) => b.url !== url);
    this.save();
    this.emit("change", "bookmarks");
  }

  addHistory(url, title) {
    if (!/^https?:/.test(url)) return;
    this.history = this.history.filter((h) => h.url !== url);
    this.history.unshift({ url, title: title || url });
    this.history.length = Math.min(this.history.length, 500);
    this.emit("change", "history");
  }

  titleHistory(url, title) {
    const entry = this.history.find((h) => h.url === url);
    if (!entry || !title || entry.title === title) return;
    entry.title = title;
    this.emit("change", "history");
  }

  clearHistory() {
    this.history = [];
    this.emit("change", "history");
  }

  suggest(text) {
    const needle = String(text || "").trim().toLowerCase();
    const seen = new Set();
    const out = [];
    for (const item of [...this.history, ...this.bookmarks]) {
      if (seen.has(item.url)) continue;
      if (needle && !item.url.toLowerCase().includes(needle) && !item.title.toLowerCase().includes(needle)) continue;
      seen.add(item.url);
      out.push({ url: item.url, title: item.title });
      if (out.length === 9) break;
    }
    return out;
  }
}

module.exports = new Store();
