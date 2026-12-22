const api = window.navigatorAPI;
const $ = (id) => document.getElementById(id);
const ART = "../assets/modern/";
const PAGE_ICON = ART + "bookmark-item.gif";
const THROBBER_IDLE = ART + "throbber-single.gif";
const THROBBER_BUSY = ART + "throbber-anim.gif";

const locationInput = $("location");
let state = null;
let editing = false;
let suggestions = [];
let picked = -1;
let typed = "";

// ---- small helpers ----

function setSrc(img, src) {
  if (img.dataset.src === src) return;
  img.dataset.src = src;
  img.src = src;
}

// Favicons come from the web and sometimes fail; fall back to the page icon.
function setIcon(img, src) {
  img.onerror = () => setSrc(img, PAGE_ICON);
  setSrc(img, src || PAGE_ICON);
}

function below(el) {
  const r = el.getBoundingClientRect();
  return [r.left, r.bottom + 2];
}

new Image().src = THROBBER_BUSY;

// ---- page area ----
// Main lays the page view over #hole, and keeps it glued there during resizes
// because these are distances from the window edges, not a rectangle.

let lastInsets = "";
function reportInsets() {
  if (window.innerHeight < 60) return; // rolled up
  const r = $("hole").getBoundingClientRect();
  const insets = { left: r.left, top: r.top, right: window.innerWidth - r.right, bottom: window.innerHeight - r.bottom };
  const key = JSON.stringify(insets);
  if (key === lastInsets) return;
  lastInsets = key;
  api.command("insets", insets);
}
new ResizeObserver(reportInsets).observe($("hole"));

// ---- sidebar panels ----

const LINKS = {
  shopping: [["Amazon", "https://www.amazon.com/"], ["eBay", "https://www.ebay.com/"], ["Etsy", "https://www.etsy.com/"], ["Craigslist", "https://www.craigslist.org/"]],
  channels: [["News", "https://apnews.com/"], ["Weather", "https://www.weather.gov/"], ["Sports", "https://www.espn.com/"], ["Technology", "https://arstechnica.com/"], ["Science", "https://www.nasa.gov/"], ["Reference", "https://www.wikipedia.org/"]],
  media: [["YouTube", "https://www.youtube.com/"], ["IMDb", "https://www.imdb.com/"], ["Internet Archive Movies", "https://archive.org/details/movies"], ["SoundCloud", "https://soundcloud.com/"], ["Bandcamp", "https://bandcamp.com/"]],
};
const PANELS = [
  ["search", "Search"], ["bookmarks", "Bookmarks"], ["history", "History"], ["buddies", "Buddy List"],
  ["shopping", "Shopping"], ["channels", "Netscape Channels"], ["media", "Movies & Music"], ["maps", "Maps & Directions"],
];

function linkButton(title, url, icon) {
  const button = document.createElement("button");
  button.className = "link";
  button.tabIndex = -1;
  button.title = url;
  const img = document.createElement("img");
  setIcon(img, icon);
  const span = document.createElement("span");
  span.textContent = title;
  button.append(img, span);
  button.addEventListener("click", (event) => api.command(event.metaKey ? "go-tab" : "go", url));
  button.addEventListener("auxclick", (event) => event.button === 1 && api.command("go-tab", url));
  return button;
}

function note(text) {
  const p = document.createElement("p");
  p.textContent = text;
  return p;
}

function searchForm(label, build) {
  const form = document.createElement("form");
  const input = document.createElement("input");
  input.className = "field";
  input.type = "text";
  input.spellcheck = false;
  const button = document.createElement("button");
  button.className = "push";
  button.textContent = label;
  form.append(input, button);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (input.value.trim()) build(input.value.trim());
  });
  return form;
}

function panelBody(name) {
  const body = document.createElement("div");
  body.className = "panel-body";
  if (name === "search") {
    body.append(note(`Search ${state.engineName}:`), searchForm("Search", (text) => api.command("search", text)));
  } else if (name === "bookmarks") {
    if (!state.bookmarks.length) body.append(note("No bookmarks yet. Press Command-D to add this page."));
    for (const b of state.bookmarks) {
      const button = linkButton(b.title, b.url);
      button.addEventListener("contextmenu", (event) => api.command("bookmark-item-menu", b.url, event.clientX, event.clientY));
      body.append(button);
    }
  } else if (name === "history") {
    if (!state.history.length) body.append(note("Pages you visit appear here until you quit."));
    for (const h of state.history) body.append(linkButton(h.title, h.url));
  } else if (name === "buddies") {
    body.append(note("AOL Instant Messenger signed off for good on December 15, 2017. These still work:"));
    for (const [t, u] of [["Google Messages", "https://messages.google.com/web/"], ["WhatsApp", "https://web.whatsapp.com/"], ["Discord", "https://discord.com/app"], ["Slack", "https://app.slack.com/client"]]) {
      body.append(linkButton(t, u, ART + "aim-16.gif"));
    }
  } else if (name === "maps") {
    body.append(note("Find a place or address:"), searchForm("Map It", (text) => api.command("go", "https://www.google.com/maps/search/" + encodeURIComponent(text))));
  } else {
    for (const [t, u] of LINKS[name]) body.append(linkButton(t, u));
  }
  return body;
}

let sidebarKey = "";
function renderSidebar() {
  const { prefs } = state;
  if (!prefs.sidebarOpen) return;
  const visible = PANELS.filter(([key]) => !prefs.hiddenPanels.includes(key));
  const selected = prefs.sidebarPanel;
  const data = selected === "bookmarks" ? state.bookmarks : selected === "history" ? state.history : state.engineName;
  const key = JSON.stringify([visible, selected, data]);
  if (key === sidebarKey) return; // keep scroll position and half-typed searches
  sidebarKey = key;
  const list = $("panel-list");
  const scroll = list.querySelector(".panel-body")?.scrollTop || 0;
  const same = list.dataset.selected === selected;
  list.dataset.selected = selected;
  list.textContent = "";
  for (const [name, label] of visible) {
    const tab = document.createElement("button");
    tab.className = "panel-tab" + (name === selected ? " selected" : "");
    tab.tabIndex = -1;
    tab.innerHTML = '<div class="left"><div class="cap"></div><div class="label"></div></div><div class="flash"></div><div class="line"></div>';
    tab.querySelector(".label").textContent = label;
    tab.addEventListener("click", () => api.command("panel", name));
    list.append(tab);
    if (name === selected) list.append(panelBody(name));
  }
  if (same && list.querySelector(".panel-body")) list.querySelector(".panel-body").scrollTop = scroll;
}

// ---- tabs ----

const tabEls = new Map();
let dragged = null;

function tabElement(id) {
  const el = document.createElement("div");
  el.className = "tab";
  el.setAttribute("role", "tab");
  el.draggable = true;
  el.append(document.createElement("img"), document.createElement("span"));
  el.addEventListener("click", () => api.command("select-tab", id));
  el.addEventListener("auxclick", (event) => event.button === 1 && api.command("close-tab", id));
  el.addEventListener("contextmenu", (event) => api.command("tab-menu", id, event.clientX, event.clientY));
  el.addEventListener("dragstart", (event) => {
    dragged = id;
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", "");
  });
  el.addEventListener("dragover", (event) => {
    if (dragged === null || dragged === id) return;
    event.preventDefault();
    el.classList.add("drop");
  });
  el.addEventListener("dragleave", () => el.classList.remove("drop"));
  el.addEventListener("drop", (event) => {
    event.preventDefault();
    el.classList.remove("drop");
    if (dragged !== null) api.command("move-tab", dragged, [...$("tabs").children].indexOf(el));
  });
  el.addEventListener("dragend", () => { dragged = null; });
  return el;
}

function renderTabs() {
  const strip = $("tabs");
  const live = new Set(state.tabs.map((t) => t.id));
  for (const [id, el] of tabEls) {
    if (live.has(id)) continue;
    el.remove();
    tabEls.delete(id);
  }
  state.tabs.forEach((tab, index) => {
    if (!tabEls.has(tab.id)) tabEls.set(tab.id, tabElement(tab.id));
    const el = tabEls.get(tab.id);
    if (strip.children[index] !== el) strip.insertBefore(el, strip.children[index] || null);
    const [img, span] = el.children;
    if (tab.loading) setSrc(img, ART + "loading.gif");
    else setIcon(img, tab.favicon);
    if (span.textContent !== tab.title) span.textContent = tab.title;
    el.title = tab.title;
    el.classList.toggle("selected", tab.id === state.active);
    el.setAttribute("aria-selected", String(tab.id === state.active));
  });
}

// ---- extension buttons ----

let extensionKey = "";
function renderExtensions() {
  const key = JSON.stringify(state.extensions);
  if (key === extensionKey) return;
  extensionKey = key;
  const bar = $("extensions");
  bar.textContent = "";
  for (const { id, title, badge, color, icon } of state.extensions) {
    const button = document.createElement("button");
    button.tabIndex = -1;
    button.title = title;
    const img = document.createElement("img");
    setIcon(img, icon);
    const label = document.createElement("span");
    label.textContent = badge;
    if (typeof color === "string") label.style.background = color;
    button.append(img, label);
    const rect = () => {
      const r = button.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    button.addEventListener("click", () => api.command("extension", id, rect()));
    button.addEventListener("contextmenu", () => api.command("extension-menu", id, rect()));
    bar.append(button);
  }
}

// ---- state from main ----

let shownTab = null;
function render(next) {
  state = next;
  const { prefs } = state;
  const classes = document.body.classList;
  classes.toggle("sidebar-open", prefs.sidebarOpen && !state.popup);
  classes.toggle("navbar-closed", !prefs.navbarOpen);
  classes.toggle("personal-closed", !prefs.personalOpen);
  classes.toggle("popup", state.popup);
  classes.toggle("one-tab", state.tabs.length < 2);
  if (!resizing) $("sidebar").style.width = prefs.sidebarWidth + "px";

  const title = state.title + " - Netscape";
  $("title").firstElementChild.textContent = title;
  document.title = title;

  $("back").disabled = !state.canGoBack;
  $("forward").disabled = !state.canGoForward;
  $("stop").disabled = !state.loading;

  setSrc($("throbber-img"), state.loading ? THROBBER_BUSY : THROBBER_IDLE);
  setIcon($("proxy"), state.favicon);

  if (shownTab !== state.active) {
    shownTab = state.active;
    editing = false;
  }
  if (!editing && locationInput.value !== state.url) locationInput.value = state.url;

  $("status").textContent = state.status;
  $("progress").style.width = Math.round(state.progress * 100) + "%";
  $("security").classList.toggle("secure", state.secure);
  $("security").title = state.secure ? "This page is encrypted" : "This page is not encrypted";
  $("find-count").textContent = state.find.text ? (state.find.total ? `${state.find.current} of ${state.find.total}` : "Not found") : "";

  renderTabs();
  renderExtensions();
  if (!state.popup) renderSidebar();
  reportInsets();
}

// ---- location field ----

function suggestionRect() {
  const r = $("urlbar").getBoundingClientRect();
  return { x: r.left, y: r.bottom, width: r.width };
}

async function suggest(text, everything = false) {
  picked = -1;
  typed = text;
  if (!text.trim() && !everything) {
    closeSuggestions();
    return;
  }
  const items = (await api.command("suggest", text, suggestionRect(), everything)) || [];
  // A slower answer for older text must not replace a newer one.
  if (typed !== text) return;
  suggestions = items;
  $("history-drop").classList.toggle("open", items.length > 0);
}

function closeSuggestions() {
  suggestions = [];
  picked = -1;
  $("history-drop").classList.remove("open");
  api.command("suggest-hide");
}

function submitLocation(newTab) {
  const text = picked >= 0 ? suggestions[picked].url : locationInput.value;
  editing = false;
  typed = "";
  closeSuggestions();
  locationInput.blur();
  api.command(newTab ? "go-tab" : "go", text);
}

locationInput.addEventListener("input", () => {
  editing = true;
  suggest(locationInput.value);
});
locationInput.addEventListener("focus", () => locationInput.select());
// Let the first click select everything instead of dropping a caret.
locationInput.addEventListener("mousedown", (event) => {
  if (document.activeElement === locationInput) return;
  event.preventDefault();
  locationInput.focus();
});
locationInput.addEventListener("blur", () => setTimeout(closeSuggestions, 150));
locationInput.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Enter") {
    event.preventDefault();
    submitLocation(event.metaKey);
  } else if (event.key === "Escape") {
    if (suggestions.length) {
      locationInput.value = typed;
      closeSuggestions();
    } else {
      editing = false;
      locationInput.value = state.url;
      locationInput.select();
      api.command("stop");
    }
  } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (!suggestions.length) {
      suggest(locationInput.value, true);
      return;
    }
    const count = suggestions.length;
    picked = event.key === "ArrowDown" ? (picked + 2) % (count + 1) - 1 : (picked + 1 + count) % (count + 1) - 1;
    editing = true;
    locationInput.value = picked < 0 ? typed : suggestions[picked].search ? typed : suggestions[picked].url;
    api.command("suggest-select", picked);
  }
});
$("history-drop").addEventListener("mousedown", (event) => {
  event.preventDefault();
  if (suggestions.length) closeSuggestions();
  else {
    locationInput.focus();
    suggest("", true);
  }
});

window.addEventListener("resize", () => suggestions.length && closeSuggestions());

// ---- controls ----

for (const name of ["back", "forward", "stop"]) $(name).addEventListener("click", () => api.command(name));
$("reload").addEventListener("click", (event) => api.command("reload", event.shiftKey));
for (const name of ["back", "forward"]) {
  let timer = null;
  const open = () => api.command(name + "-menu", ...below($(name)));
  $(name).addEventListener("contextmenu", open);
  $(name).addEventListener("mousedown", (event) => { if (event.button === 0) timer = setTimeout(open, 450); });
  for (const type of ["mouseup", "mouseleave"]) $(name).addEventListener(type, () => clearTimeout(timer));
}
$("keyword").addEventListener("click", () => api.command("history-menu", ...below($("keyword"))));
$("search").addEventListener("click", () => {
  const text = editing ? locationInput.value.trim() : "";
  editing = false;
  api.command("search", text);
});
$("proxy").addEventListener("click", () => api.command("bookmark"));
$("print").addEventListener("click", () => api.command("print"));
$("print-drop").addEventListener("click", () => api.command("print-menu", ...below($("print-drop"))));
$("throbber").addEventListener("click", () => api.command("home"));
$("bookmarks-folder").addEventListener("click", () => api.command("bookmarks-menu", ...below($("bookmarks-folder"))));
$("sidebar-tab").addEventListener("click", () => api.command("layout", { sidebarOpen: !state.prefs.sidebarOpen }));
$("sidebar-close").addEventListener("click", () => api.command("layout", { sidebarOpen: false }));
$("panels").addEventListener("click", () => api.command("panels-menu", ...below($("panels"))));
$("new-tab").addEventListener("click", () => api.command("new-tab"));
$("close-tab").addEventListener("click", () => api.command("close-tab"));
$("security").addEventListener("click", () => api.command("security"));
document.querySelector(".fill").addEventListener("dblclick", () => api.command("new-tab"));
for (const el of document.querySelectorAll("[data-cmd]")) el.addEventListener("click", () => api.command(el.dataset.cmd));
for (const el of document.querySelectorAll("[data-go]")) el.addEventListener("click", (event) => api.command(event.metaKey ? "go-tab" : "go", el.dataset.go));
for (const el of document.querySelectorAll("[data-panel]")) el.addEventListener("click", () => api.command("panel", el.dataset.panel));
for (const el of document.querySelectorAll("[data-toggle]")) {
  el.addEventListener("click", () => api.command("layout", { [el.dataset.toggle]: !state.prefs[el.dataset.toggle] }));
}

// Splitter: live width while dragging, saved once at the end.
let resizing = false;
$("splitter").firstElementChild.addEventListener("click", () => api.command("layout", { sidebarOpen: false }));
$("splitter").addEventListener("pointerdown", (event) => {
  if (event.target !== $("splitter")) return;
  resizing = true;
  $("splitter").setPointerCapture(event.pointerId);
  const start = event.clientX - $("sidebar").offsetWidth;
  let width = $("sidebar").offsetWidth;
  const move = (e) => {
    width = Math.min(420, Math.max(140, e.clientX - start));
    $("sidebar").style.width = width + "px";
  };
  const done = () => {
    resizing = false;
    $("splitter").removeEventListener("pointermove", move);
    api.command("layout", { sidebarWidth: width });
  };
  $("splitter").addEventListener("pointermove", move);
  $("splitter").addEventListener("lostpointercapture", done, { once: true });
});

// The grow box in the bottom right corner.
$("grow").addEventListener("pointerdown", (event) => {
  $("grow").setPointerCapture(event.pointerId);
  const from = { x: event.screenX, y: event.screenY, width: window.innerWidth, height: window.innerHeight };
  const move = (e) => api.command("win-grow", from.width + e.screenX - from.x, from.height + e.screenY - from.y);
  $("grow").addEventListener("pointermove", move);
  $("grow").addEventListener("lostpointercapture", () => $("grow").removeEventListener("pointermove", move), { once: true });
});

// ---- find ----

function find(forward, next) {
  api.command("find", $("find").value, forward, next);
}
function closeFind() {
  $("findbar").hidden = true;
  api.command("find-close");
}
$("find").addEventListener("input", () => find(true, false));
$("find").addEventListener("keydown", (event) => {
  if (event.key === "Enter") find(!event.shiftKey, true);
  if (event.key === "Escape") closeFind();
});
$("find-next").addEventListener("click", () => find(true, true));
$("find-prev").addEventListener("click", () => find(false, true));
$("find-close").addEventListener("click", closeFind);

// Dropping a link or address on the window opens it.
document.addEventListener("dragover", (event) => event.preventDefault());
document.addEventListener("drop", (event) => {
  event.preventDefault();
  const url = event.dataTransfer.getData("text/uri-list") || event.dataTransfer.getData("text/plain");
  if (dragged === null && url) api.command("go", url.split("\n")[0]);
});

api.on("state", render);
api.on("focus-location", () => {
  locationInput.focus();
  locationInput.select();
});
api.on("show-find", () => {
  $("findbar").hidden = false;
  $("find").focus();
  $("find").select();
});
api.on("focus-panel", () => {
  document.querySelector(".panel-body input")?.focus();
});
api.on("window-focus", (focused) => document.body.classList.toggle("inactive", !focused));
api.command("ready");
