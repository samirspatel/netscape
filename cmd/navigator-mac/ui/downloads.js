const list = document.getElementById("list");
const api = window.navigatorAPI;

function size(bytes) {
  if (bytes < 1024) return bytes + " bytes";
  if (bytes < 1048576) return (bytes / 1024).toFixed(0) + " KB";
  if (bytes < 1073741824) return (bytes / 1048576).toFixed(1) + " MB";
  return (bytes / 1073741824).toFixed(2) + " GB";
}

function button(label, action, id) {
  const el = document.createElement("button");
  el.textContent = label;
  el.addEventListener("click", () => api.command("downloads-command", action, id));
  return el;
}

function describe(d) {
  if (d.state === "completed") return size(d.received) + " - Finished";
  if (d.state === "cancelled") return "Cancelled";
  if (d.state !== "progressing") return "Failed";
  return size(d.received) + (d.total ? " of " + size(d.total) : "") + (d.paused ? " - Paused" : "");
}

function render(items) {
  list.textContent = "";
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "No downloads.";
    list.append(empty);
  }
  for (const d of items) {
    const row = document.createElement("div");
    row.className = "item";
    const info = document.createElement("div");
    info.className = "info";
    const name = document.createElement("div");
    name.textContent = d.name;
    info.append(name);
    if (d.state === "progressing" && d.total) {
      const bar = document.createElement("div");
      bar.className = "bar";
      const fill = document.createElement("i");
      fill.style.width = (100 * d.received) / d.total + "%";
      bar.append(fill);
      info.append(bar);
    }
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = describe(d);
    info.append(meta);
    row.append(info);
    if (d.state === "progressing") row.append(button(d.paused ? "Resume" : "Pause", "pause", d.id), button("Cancel", "cancel", d.id));
    if (d.state === "completed") row.append(button("Open", "open", d.id), button("Show in Finder", "reveal", d.id));
    list.append(row);
  }
}

api.on("downloads", render);
api.command("downloads-list").then(render);
document.getElementById("clear").addEventListener("click", () => api.command("downloads-command", "clear"));
