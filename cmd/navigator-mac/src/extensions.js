// Chrome extension install path. Electron loads unpacked directories only, so
// CRX files and Chrome Web Store IDs are unpacked into the persistent profile.
const { app, session, BrowserWindow, dialog, net } = require("electron");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

const STORE_ID = /^[a-p]{32}$/;
let managerWin = null;

function extensionsRoot() {
  return path.join(app.getPath("userData"), "extensions");
}

function registryPath() {
  return path.join(app.getPath("userData"), "extensions.json");
}

function readRegistry() {
  try {
    return JSON.parse(fs.readFileSync(registryPath(), "utf8"));
  } catch {
    return [];
  }
}

function writeRegistry(entries) {
  fs.mkdirSync(path.dirname(registryPath()), { recursive: true });
  fs.writeFileSync(registryPath(), JSON.stringify(entries, null, 2));
}

function findManifestDir(root) {
  const direct = path.join(root, "manifest.json");
  if (fs.existsSync(direct)) return root;
  const kids = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory());
  for (const kid of kids) {
    const candidate = path.join(root, kid.name);
    if (fs.existsSync(path.join(candidate, "manifest.json"))) return candidate;
  }
  throw new Error("No manifest.json found in " + root);
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  }
}

function crxToZipBuffer(buf) {
  if (buf.length < 16 || buf.slice(0, 4).toString() !== "Cr24") {
    throw new Error("Not a CRX file");
  }
  const version = buf.readUInt32LE(4);
  if (version === 3) {
    const headerSize = buf.readUInt32LE(8);
    return buf.slice(12 + headerSize);
  }
  if (version === 2) {
    const pubLen = buf.readUInt32LE(8);
    const sigLen = buf.readUInt32LE(12);
    return buf.slice(16 + pubLen + sigLen);
  }
  throw new Error("Unsupported CRX version " + version);
}

// Read one level of a protobuf message as [field number, bytes] pairs.
function protoFields(buf) {
  const fields = [];
  let at = 0;
  const varint = () => {
    let value = 0;
    for (let shift = 1; ; shift *= 128) {
      const byte = buf[at];
      at += 1;
      value += (byte & 127) * shift;
      if (!(byte & 128)) return value;
    }
  };
  while (at < buf.length) {
    const tag = varint();
    if (tag % 8 !== 2) throw new Error("Unexpected CRX header");
    const length = varint();
    fields.push([Math.floor(tag / 8), buf.subarray(at, at + length)]);
    at += length;
  }
  return fields;
}

// An extension's ID is a hash of its public key. Unpacking drops the key, and
// services such as 1Password only answer the ID they published, so find the key
// in the package and put it in the manifest.
function crxPublicKey(buf) {
  if (buf.readUInt32LE(4) !== 3) return buf.subarray(16, 16 + buf.readUInt32LE(8));
  const header = protoFields(buf.subarray(12, 12 + buf.readUInt32LE(8)));
  const signed = header.find(([field]) => field === 10000);
  const id = signed && protoFields(signed[1])[0][1];
  for (const [field, proof] of header) {
    if (field !== 2 && field !== 3) continue;
    const key = protoFields(proof).find(([n]) => n === 1)?.[1];
    if (key && id && crypto.createHash("sha256").update(key).digest().subarray(0, 16).equals(id)) return key;
  }
  return null;
}

function unpackZip(zipPath, dest) {
  fs.mkdirSync(dest, { recursive: true });
  execFileSync("unzip", ["-o", "-q", zipPath, "-d", dest]);
  return findManifestDir(dest);
}

function parseStoreId(raw) {
  const text = String(raw || "").trim();
  if (STORE_ID.test(text)) return text;
  const match = text.match(/\/([a-p]{32})(?:[/?#]|$)/);
  return match ? match[1] : "";
}

function downloadBuffer(url) {
  return new Promise((resolve, reject) => {
    const request = net.request({ url, redirect: "follow" });
    request.setHeader(
      "User-Agent",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/" +
        (process.versions.chrome || "131.0.0.0") +
        " Safari/537.36"
    );
    const chunks = [];
    request.on("response", (response) => {
      if (response.statusCode >= 400) {
        reject(new Error("Download failed: HTTP " + response.statusCode));
        return;
      }
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve(Buffer.concat(chunks)));
      response.on("error", reject);
    });
    request.on("error", reject);
    request.end();
  });
}

function storeCrxUrl(id) {
  const chromeVersion = process.versions.chrome || "131.0.0.0";
  const x = encodeURIComponent("id=" + id + "&installsource=ondemand&uc");
  return (
    "https://clients2.google.com/service/update2/crx?response=redirect&acceptformat=crx2,crx3&prodversion=" +
    chromeVersion +
    "&x=" +
    x
  );
}

function loadedByPath(manifestDir) {
  return session.defaultSession.extensions.getAllExtensions().find((ext) => ext.path === manifestDir) || null;
}

// Only ever deletes Navigator's own unpacked copy, never a folder you chose.
function deleteFiles(entry) {
  const root = extensionsRoot() + path.sep;
  if (!entry.path?.startsWith(root)) return;
  const top = entry.path.slice(root.length).split(path.sep)[0];
  if (top) fs.rmSync(root + top, { recursive: true, force: true });
}

async function loadUnpacked(dir) {
  const manifestDir = findManifestDir(dir);
  const already = loadedByPath(manifestDir);
  const loaded =
    already ||
    (await session.defaultSession.extensions.loadExtension(manifestDir, {
      allowFileAccess: false,
    }));
  const known = readRegistry();
  known.filter((item) => item.id === loaded.id && item.path !== manifestDir).forEach(deleteFiles);
  const entries = known.filter((item) => item.id !== loaded.id && item.path !== manifestDir);
  entries.push({
    id: loaded.id,
    name: loaded.name,
    version: loaded.version,
    path: manifestDir,
  });
  writeRegistry(entries);
  return loaded;
}

async function installFromFolder(folder) {
  const manifestDir = findManifestDir(folder);
  const manifest = JSON.parse(fs.readFileSync(path.join(manifestDir, "manifest.json"), "utf8"));
  const slug =
    String(manifest.name || "extension")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "extension";
  const dest = path.join(extensionsRoot(), slug + "-" + Date.now());
  copyDir(manifestDir, dest);
  return loadUnpacked(dest);
}

async function installFromCrx(buf) {
  const zipBuf = crxToZipBuffer(buf);
  const dest = path.join(extensionsRoot(), "crx-" + Date.now());
  fs.mkdirSync(dest, { recursive: true });
  const zipPath = path.join(dest, "extension.zip");
  fs.writeFileSync(zipPath, zipBuf);
  const unpacked = unpackZip(zipPath, path.join(dest, "unpacked"));
  fs.rmSync(zipPath);
  const key = crxPublicKey(buf);
  if (key) {
    const file = path.join(unpacked, "manifest.json");
    // Some manifests start with a byte order mark, which JSON.parse rejects.
    const manifest = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    manifest.key = key.toString("base64");
    fs.writeFileSync(file, JSON.stringify(manifest, null, 2));
  }
  return loadUnpacked(unpacked);
}

async function installFromStore(raw) {
  const id = parseStoreId(raw);
  if (!id) throw new Error("Could not find a Chrome Web Store extension id");
  const buf = await downloadBuffer(storeCrxUrl(id));
  if (buf.slice(0, 4).toString() !== "Cr24") {
    throw new Error("Chrome Web Store did not return a CRX package for " + id);
  }
  return installFromCrx(buf);
}

async function installFromSource(raw) {
  const text = String(raw || "").trim();
  if (!text) throw new Error("Nothing to install");
  if (fs.existsSync(text)) {
    const stat = fs.statSync(text);
    if (stat.isDirectory()) return installFromFolder(text);
    if (text.toLowerCase().endsWith(".zip")) {
      const dest = path.join(extensionsRoot(), "zip-" + Date.now());
      return loadUnpacked(unpackZip(text, dest));
    }
    return installFromCrx(fs.readFileSync(text));
  }
  if (parseStoreId(text) || /chromewebstore\.google\.com|chrome\.google\.com\/webstore/.test(text)) {
    return installFromStore(text);
  }
  throw new Error("Install a folder, .crx, .zip, Chrome Web Store URL, or extension id");
}

async function restoreExtensions() {
  fs.mkdirSync(extensionsRoot(), { recursive: true });
  const kept = [];
  for (const entry of readRegistry()) {
    if (!entry.path || !fs.existsSync(path.join(entry.path, "manifest.json"))) continue;
    try {
      const loaded = loadedByPath(entry.path) || (await session.defaultSession.extensions.loadExtension(entry.path));
      kept.push({
        id: loaded.id,
        name: loaded.name,
        version: loaded.version,
        path: entry.path,
      });
    } catch (err) {
      console.error("Failed to restore extension", entry.path, err);
    }
  }
  writeRegistry(kept);
  return kept;
}

function popupPath(ext) {
  const manifest = ext.manifest || {};
  return (
    manifest.action?.default_popup ||
    manifest.browser_action?.default_popup ||
    manifest.page_action?.default_popup ||
    manifest.options_page ||
    manifest.options_ui?.page ||
    ""
  );
}

function listInstalled() {
  const loaded = session.defaultSession.extensions.getAllExtensions();
  return loaded.map((ext) => ({
    id: ext.id,
    name: ext.name,
    version: ext.version,
    path: ext.path,
    url: ext.url,
    popup: popupPath(ext),
  }));
}

function openExtension(id) {
  const ext = session.defaultSession.extensions.getExtension(id);
  if (!ext) throw new Error("Extension is not loaded");
  const popup = popupPath(ext);
  if (!popup) throw new Error(ext.name + " has no window to open. It works on web pages by itself.");
  const target = ext.url.replace(/\/$/, "") + "/" + popup.replace(/^\//, "");
  const win = new BrowserWindow({
    width: 420,
    height: 560,
    title: ext.name,
    backgroundColor: "#ffffff",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadURL(target).catch((err) => {
    console.error("Failed to open extension", target, err);
  });
  return { ok: true, url: target, name: ext.name };
}

function removeInstalled(id) {
  session.defaultSession.extensions.removeExtension(id);
  const known = readRegistry();
  known.filter((item) => item.id === id).forEach(deleteFiles);
  writeRegistry(known.filter((item) => item.id !== id));
}

function publicExtension(ext) {
  return { id: ext.id, name: ext.name, version: ext.version, path: ext.path };
}

async function wrapInstall(work) {
  try {
    const loaded = await work();
    if (!loaded) return null;
    return publicExtension(loaded);
  } catch (err) {
    return { error: err.message || String(err) };
  }
}

function showManager(parent) {
  if (managerWin && !managerWin.isDestroyed()) {
    managerWin.focus();
    return managerWin;
  }
  managerWin = new BrowserWindow({
    width: 560,
    height: 520,
    title: "Extensions",
    parent: parent || undefined,
    backgroundColor: "#c7d0d9",
    webPreferences: {
      preload: path.join(__dirname, "preload-extensions.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  managerWin.loadFile(path.join(__dirname, "..", "ui", "extensions.html"));
  managerWin.on("closed", () => {
    managerWin = null;
  });
  return managerWin;
}

async function installFromArgv(argv = process.argv) {
  const results = [];
  for (const arg of argv) {
    if (arg.startsWith("--install-extension=")) {
      results.push(await installFromSource(arg.slice("--install-extension=".length)));
    }
    if (arg.startsWith("--install-store=")) {
      results.push(await installFromStore(arg.slice("--install-store=".length)));
    }
    if (arg.startsWith("--open-extension=")) {
      const wanted = arg.slice("--open-extension=".length);
      const match =
        session.defaultSession.extensions.getExtension(wanted) ||
        session.defaultSession.extensions.getAllExtensions().find((ext) => ext.name === wanted);
      if (!match) {
        console.error("Extension is not loaded:", wanted);
        continue;
      }
      results.push(openExtension(match.id));
    }
  }
  return results;
}

function registerIpc(ipcMain) {
  ipcMain.handle("extensions-list", () => listInstalled());
  ipcMain.handle("extensions-install-folder", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const picked = await dialog.showOpenDialog(win, {
      properties: ["openDirectory"],
      title: "Choose unpacked extension folder",
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    return wrapInstall(() => installFromFolder(picked.filePaths[0]));
  });
  ipcMain.handle("extensions-install-file", async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const picked = await dialog.showOpenDialog(win, {
      properties: ["openFile"],
      title: "Choose extension package",
      filters: [{ name: "Extensions", extensions: ["crx", "zip"] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    return wrapInstall(() => installFromSource(picked.filePaths[0]));
  });
  ipcMain.handle("extensions-install-source", async (_event, text) => wrapInstall(() => installFromSource(text)));
  ipcMain.handle("extensions-open", (_event, id) => {
    try {
      return openExtension(id);
    } catch (err) {
      return { ok: false, error: err.message || String(err) };
    }
  });
  ipcMain.handle("extensions-remove", (_event, id) => {
    removeInstalled(id);
    return true;
  });
}

module.exports = {
  restoreExtensions,
  installFromFolder,
  installFromCrx,
  installFromStore,
  installFromSource,
  installFromArgv,
  listInstalled,
  openExtension,
  removeInstalled,
  showManager,
  registerIpc,
};
