const FRAME_COUNT = 39;
const IDLE_FRAME = 0;
const FIRST_BUSY_FRAME = 1;
const FRAME_MS = 70;
const SKIN_WIDTH = 1096;
const HOME_LOCATION = "http://www.artistepo.com/main.html";

const locationInput = document.getElementById("location");
const locationCanvas = document.getElementById("location-canvas");
const locationWrap = document.getElementById("location-wrap");
const statusText = document.getElementById("status-text");
const statusCanvas = document.getElementById("status-canvas");
const throbber = document.getElementById("throbber");
const throbberImg = document.getElementById("throbber-img");
const findBar = document.getElementById("findbar");
const findInput = document.getElementById("find");
const buttons = [...document.querySelectorAll(".tool")];
const menuPopup = document.getElementById("menu-popup");

const MENUS = {
  file: [
    ["New Navigator Window", "new-window"],
    ["Open Location...", "focus-location"],
    ["Print...", "print"],
    ["Close", "win-close"],
  ],
  edit: [
    ["Find in Page...", "show-find"],
  ],
  view: [
    ["Reload", "reload"],
    ["Stop", "stop"],
  ],
  go: [
    ["Back", "back"],
    ["Forward", "forward"],
    ["Home", "home"],
    ["Search", "search"],
  ],
  communicator: [
    ["Navigator", "home"],
    ["WebMail", "webmail"],
    ["Address Book", "people"],
    ["Install Extension...", "install-extension"],
    ["Extensions...", "extensions"],
  ],
  help: [
    ["About Netscape", "about"],
  ],
};

// The nav skin already shows Back on, Forward/Stop off, Security unlocked.
const SKIN_STATE = {
  back: false,
  forward: true,
  reload: false,
  home: false,
  search: false,
  netscape: false,
  print: false,
  security: false,
  stop: true,
};

const throbberFrames = [];
for (let i = 0; i < FRAME_COUNT; i += 1) {
  const img = new Image();
  img.src = "assets/throbber/" + String(i).padStart(2, "0") + ".png";
  throbberFrames.push(img);
}

let loading = false;
let frame = IDLE_FRAME;
let timer = null;
let locationDirty = false;
let shownLocation = HOME_LOCATION;

function iconPath(name, state) {
  if (name === "netscape") return "assets/ns4/netscape.png";
  if (state === "disabled") return "assets/ns4-tools/" + name + "-disabled.png";
  return "assets/ns4-tools/" + name + ".png";
}

function labelPath(name, disabled) {
  return "assets/ns4/labels/" + name + (disabled ? "-disabled" : "") + ".png";
}

function ensureToolBits(button) {
  if (button.querySelector("img")) return;
  const icon = document.createElement("img");
  icon.alt = "";
  const span = document.createElement("span");
  const label = document.createElement("img");
  label.alt = button.dataset.cmd;
  span.appendChild(label);
  button.appendChild(icon);
  button.appendChild(span);
}

function setButtonIcon(button, state) {
  ensureToolBits(button);
  const disabled = state === "disabled";
  button.querySelector("img").src = iconPath(button.dataset.icon, state);
  button.querySelector("span img").src = labelPath(button.dataset.cmd, disabled);
}

function drawPixelText(canvas, text, bg, fg) {
  const scale = 2;
  const off = document.createElement("canvas");
  off.width = Math.ceil(canvas.width / scale);
  off.height = Math.ceil(canvas.height / scale);
  const ctx = off.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, off.width, off.height);
  ctx.fillStyle = fg;
  ctx.font = '11px "Microsoft Sans Serif"';
  ctx.textBaseline = "top";
  ctx.fillText(text, 3, 2);
  const out = canvas.getContext("2d");
  out.imageSmoothingEnabled = false;
  out.clearRect(0, 0, canvas.width, canvas.height);
  out.drawImage(off, 0, 0, off.width, off.height, 0, 0, off.width * scale, off.height * scale);
}

function showLocation(url) {
  shownLocation = url || "";
  locationInput.value = shownLocation;
  if (!shownLocation || shownLocation === HOME_LOCATION) {
    locationCanvas.hidden = true;
    locationInput.classList.remove("editing");
    return;
  }
  locationCanvas.hidden = false;
  drawPixelText(locationCanvas, shownLocation, "#ffffff", "#000000");
}

function showStatus(text) {
  statusText.textContent = text;
  if (!text || text === "Document: Done") {
    statusCanvas.hidden = true;
    return;
  }
  statusCanvas.hidden = false;
  drawPixelText(statusCanvas, text, "#c0c0c0", "#000000");
}

function showThrobberFrame(index) {
  frame = index;
  const next = throbberFrames[index];
  throbberImg.src = next ? next.src : "assets/throbber/" + String(index).padStart(2, "0") + ".png";
}

function startThrobber() {
  if (timer) return;
  showThrobberFrame(FIRST_BUSY_FRAME);
  timer = setInterval(() => {
    let next = frame + 1;
    if (next >= FRAME_COUNT) next = FIRST_BUSY_FRAME;
    showThrobberFrame(next);
  }, FRAME_MS);
}

function stopThrobber() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
  showThrobberFrame(IDLE_FRAME);
}

function applyTool(button, disabled, iconName) {
  const cmd = button.dataset.cmd;
  if (iconName) button.dataset.icon = iconName;
  const skinDisabled = SKIN_STATE[cmd];
  const dirty = disabled !== skinDisabled || (cmd === "security" && button.dataset.icon !== "unlock");
  button.classList.toggle("dirty", dirty);
  button.disabled = disabled;
  if (dirty) setButtonIcon(button, disabled ? "disabled" : "");
}

function applyState(state) {
  const home = state.url && state.url.includes("/start.html");
  if (!locationDirty && document.activeElement !== locationInput) {
    if (home) showLocation(HOME_LOCATION);
    else if (state.url && !state.url.startsWith("file:")) showLocation(state.url);
    else showLocation(state.url || "");
  }
  showStatus(state.status || "Document: Done");

  const security = document.querySelector('[data-cmd="security"]');
  applyTool(security, false, state.secure ? "lock" : "unlock");

  for (const button of buttons) {
    const cmd = button.dataset.cmd;
    if (cmd === "security") continue;
    let disabled = false;
    if (cmd === "back") disabled = !state.canGoBack;
    if (cmd === "forward") disabled = !state.canGoForward;
    if (cmd === "stop") disabled = !state.loading;
    if (cmd === "reload") disabled = !!state.loading;
    // Keep the reference toolbar on the home page so the window matches the picture.
    if (home && cmd !== "security") {
      button.classList.remove("dirty");
      button.disabled = disabled;
      continue;
    }
    applyTool(button, disabled);
  }

  if (state.loading && !loading) startThrobber();
  if (!state.loading && loading) stopThrobber();
  loading = !!state.loading;
}

function hideMenus() {
  menuPopup.hidden = true;
  document.querySelectorAll(".menu").forEach((el) => el.classList.remove("open"));
}

function showMenu(button) {
  const items = MENUS[button.dataset.menu] || [];
  menuPopup.innerHTML = "";
  for (const [label, cmd] of items) {
    const item = document.createElement("button");
    item.type = "button";
    item.textContent = label;
    item.addEventListener("click", () => {
      hideMenus();
      if (cmd === "focus-location") {
        locationInput.focus();
        locationInput.select();
      } else if (cmd === "show-find") {
        openFind();
      } else {
        window.navigatorAPI.command(cmd);
      }
    });
    menuPopup.appendChild(item);
  }
  const rect = button.getBoundingClientRect();
  menuPopup.style.left = rect.left + "px";
  menuPopup.hidden = false;
  document.querySelectorAll(".menu").forEach((el) => el.classList.remove("open"));
  button.classList.add("open");
}

function pinRight(selector, baseLeft, dx) {
  document.querySelector(selector).style.left = baseLeft + dx + "px";
}

function reflowChrome() {
  const dx = Math.max(0, window.innerWidth - SKIN_WIDTH);
  pinRight('#titlebar [data-win="minimize"]', 982, dx);
  pinRight('#titlebar [data-win="maximize"]', 1014, dx);
  pinRight('#titlebar [data-win="close"]', 1048, dx);
  pinRight('#navbar [data-cmd="stop"]', 958, dx);
  pinRight("#throbber", 1012, dx);
  pinRight("#location-drop", 1026, dx);

  const locWidth = 636 + dx;
  locationWrap.style.width = locWidth + "px";
  locationCanvas.style.width = locWidth + "px";
  locationInput.style.width = locWidth + "px";
  if (locationCanvas.width !== locWidth) {
    locationCanvas.width = locWidth;
    locationCanvas.height = 30;
  }

  const statusWidth = 344 + dx;
  statusCanvas.style.width = statusWidth + "px";
  if (statusCanvas.width !== statusWidth) {
    statusCanvas.width = statusWidth;
    statusCanvas.height = 22;
  }

  if (!locationCanvas.hidden) showLocation(shownLocation);
  if (!statusCanvas.hidden) showStatus(statusText.textContent);
}

for (const button of buttons) {
  button.addEventListener("click", () => {
    window.navigatorAPI.command(button.dataset.cmd);
  });
}

document.querySelectorAll("[data-cmd]").forEach((el) => {
  if (el.classList.contains("tool")) return;
  el.addEventListener("click", () => window.navigatorAPI.command(el.dataset.cmd));
});

throbber.addEventListener("click", () => {
  window.navigatorAPI.command("home");
});

document.querySelectorAll("#titlebar [data-win]").forEach((button) => {
  button.addEventListener("click", () => {
    window.navigatorAPI.command("win-" + button.dataset.win);
  });
});

document.querySelectorAll(".menu").forEach((button) => {
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    if (button.classList.contains("open")) hideMenus();
    else showMenu(button);
  });
});
document.addEventListener("click", hideMenus);

locationInput.addEventListener("input", () => {
  locationDirty = true;
  locationCanvas.hidden = true;
  locationInput.classList.add("editing");
});
locationInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    locationDirty = false;
    locationInput.classList.remove("editing");
    window.navigatorAPI.command("go", locationInput.value);
    locationInput.blur();
  }
});
locationInput.addEventListener("focus", () => {
  locationInput.classList.add("editing");
  locationCanvas.hidden = true;
  locationInput.select();
});
locationInput.addEventListener("blur", () => {
  locationDirty = false;
  locationInput.classList.remove("editing");
  showLocation(shownLocation);
});

function openFind() {
  findBar.hidden = false;
  document.body.classList.add("find-open");
  window.navigatorAPI.command("find-open");
  findInput.focus();
  findInput.select();
}

function closeFind() {
  findBar.hidden = true;
  document.body.classList.remove("find-open");
  window.navigatorAPI.command("find-close");
}

findInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") window.navigatorAPI.command("find", findInput.value);
  if (event.key === "Escape") closeFind();
});
document.getElementById("find-close").addEventListener("click", closeFind);

window.addEventListener("resize", reflowChrome);
showThrobberFrame(IDLE_FRAME);
reflowChrome();
showLocation(HOME_LOCATION);
window.navigatorAPI.onState(applyState);
window.navigatorAPI.onFocusLocation(() => {
  locationInput.focus();
  locationInput.select();
});
window.navigatorAPI.onFind(openFind);
window.navigatorAPI.command("ready");
