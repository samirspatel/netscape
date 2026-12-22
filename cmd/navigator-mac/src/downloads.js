const { app, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const { showDialog, broadcast } = require("./dialogs");

const items = [];
let nextId = 1;

function uniquePath(dir, name) {
  const safe = path.basename(name).replace(/[/:\0]/g, "_") || "download";
  const { name: base, ext } = path.parse(safe);
  const taken = new Set(items.filter((d) => d.state === "progressing").map((d) => d.path));
  let candidate = path.join(dir, safe);
  for (let i = 1; fs.existsSync(candidate) || taken.has(candidate); i += 1) {
    candidate = path.join(dir, `${base} (${i})${ext}`);
  }
  return candidate;
}

function list() {
  return items.map(({ item, ...rest }) => rest);
}

function publish() {
  broadcast("downloads", list());
}

function show() {
  showDialog("downloads", { title: "Download Manager", width: 520, height: 320, minimizable: true });
}

function installDownloads(ses, onStatus) {
  ses.on("will-download", (_event, item, contents) => {
    const file = uniquePath(app.getPath("downloads"), item.getFilename());
    item.setSavePath(file);
    const entry = {
      id: nextId++, name: path.basename(file), path: file, url: item.getURL(),
      received: 0, total: item.getTotalBytes(), state: "progressing", paused: false, item,
    };
    items.unshift(entry);
    show();
    onStatus(contents, `Saving ${entry.name}...`, true);
    item.on("updated", () => {
      entry.received = item.getReceivedBytes();
      entry.total = item.getTotalBytes();
      entry.paused = item.isPaused();
      publish();
    });
    item.once("done", (_e, state) => {
      entry.received = item.getReceivedBytes();
      entry.state = state;
      entry.item = null;
      if (state === "completed") app.dock?.downloadFinished(file);
      onStatus(contents, state === "completed" ? `Saved ${entry.name}` : `Download ${state}: ${entry.name}`, false);
      publish();
    });
    publish();
  });
}

async function command(action, id) {
  const entry = items.find((d) => d.id === id);
  if (action === "clear") {
    // Clears finished rows from this list. Files on disk are never touched.
    for (let i = items.length - 1; i >= 0; i -= 1) if (items[i].state !== "progressing") items.splice(i, 1);
  }
  if (entry && action === "open") await shell.openPath(entry.path);
  if (entry && action === "reveal") shell.showItemInFolder(entry.path);
  if (entry?.item && action === "cancel") entry.item.cancel();
  if (entry?.item && action === "pause") {
    if (entry.item.isPaused()) entry.item.resume();
    else entry.item.pause();
    entry.paused = entry.item.isPaused();
  }
  publish();
  return list();
}

module.exports = { installDownloads, show, list, command, active: () => items.filter((d) => d.state === "progressing").length };
