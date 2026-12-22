const listEl = document.getElementById("list");
const statusEl = document.getElementById("status");
const sourceEl = document.getElementById("source");

function setStatus(text) {
  statusEl.textContent = text || "";
}

function render(items) {
  listEl.innerHTML = "";
  if (!items.length) {
    listEl.innerHTML = '<div class="empty">No extensions are installed.</div>';
    return;
  }
  for (const item of items) {
    const row = document.createElement("div");
    row.className = "item";
    const info = document.createElement("div");
    info.className = "info";
    const name = document.createElement("div");
    name.textContent = item.name + " " + item.version;
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = item.id;
    info.appendChild(name);
    info.appendChild(meta);
    const actions = document.createElement("div");
    actions.className = "row";
    const openBtn = document.createElement("button");
    openBtn.type = "button";
    openBtn.textContent = "Open";
    openBtn.addEventListener("click", async () => {
      const result = await window.extensionsAPI.open(item.id);
      setStatus(result && result.ok ? "Opened " + item.name : (result && result.error) || "Could not open extension");
    });
    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", async () => {
      await window.extensionsAPI.remove(item.id);
      await refresh();
      setStatus("Removed " + item.name);
    });
    actions.appendChild(openBtn);
    actions.appendChild(removeBtn);
    row.appendChild(info);
    row.appendChild(actions);
    listEl.appendChild(row);
  }
}

async function refresh() {
  const items = await window.extensionsAPI.list();
  render(items || []);
}

async function runInstall(fn) {
  setStatus("Installing...");
  try {
    const result = await fn();
    if (!result) {
      setStatus("");
      return;
    }
    if (result.error) {
      setStatus(result.error);
      return;
    }
    await refresh();
    setStatus("Installed " + result.name + " " + result.version);
  } catch (err) {
    setStatus(err.message || String(err));
  }
}

document.getElementById("install-folder").addEventListener("click", () => {
  runInstall(() => window.extensionsAPI.installFolder());
});
document.getElementById("install-file").addEventListener("click", () => {
  runInstall(() => window.extensionsAPI.installFile());
});
document.getElementById("install-source").addEventListener("click", () => {
  runInstall(() => window.extensionsAPI.installSource(sourceEl.value));
});
sourceEl.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    runInstall(() => window.extensionsAPI.installSource(sourceEl.value));
  }
});

refresh();
