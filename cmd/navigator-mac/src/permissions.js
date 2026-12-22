// Electron grants every permission by default. Navigator asks instead, and
// remembers the answer per site until it quits.
const { dialog, BrowserWindow, systemPreferences, desktopCapturer } = require("electron");
const { hostOf, isInternal } = require("./urls");

const ALWAYS = new Set(["fullscreen", "pointerLock", "clipboard-sanitized-write", "speaker-selection", "storage-access", "top-level-storage-access"]);
const ASK = {
  media: "use your camera or microphone",
  geolocation: "know your location",
  notifications: "show notifications",
  "clipboard-read": "read the clipboard",
  "display-capture": "record the screen",
  midi: "use MIDI devices",
  midiSysex: "use MIDI devices",
  keyboardLock: "capture the whole keyboard",
  "window-management": "manage windows on your displays",
  fileSystem: "edit a file you choose",
  "idle-detection": "know when you are idle",
};
const answers = new Map();

function describe(permission, details) {
  if (permission !== "media") return ASK[permission];
  const types = details.mediaTypes || [];
  if (types.length === 1) return types[0] === "video" ? "use your camera" : "use your microphone";
  return "use your camera and microphone";
}

async function decide(contents, permission, details) {
  const url = details.requestingUrl || contents?.getURL() || "";
  if (ALWAYS.has(permission) || isInternal(url)) return true;
  if (!ASK[permission]) return false;
  const what = describe(permission, details);
  const key = hostOf(url) + "|" + what;
  if (!answers.has(key)) {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    // Leaving the page withdraws the question, and that is not an answer.
    const left = new AbortController();
    const onNavigate = (event) => {
      if (event.isMainFrame && !event.isSameDocument) left.abort();
    };
    const onGone = () => left.abort();
    contents?.on("did-start-navigation", onNavigate);
    contents?.once("destroyed", onGone);
    // One question per site and permission, even if the page asks repeatedly.
    answers.set(key, dialog.showMessageBox(win, {
      signal: left.signal,
      type: "question",
      message: `Allow ${hostOf(url) || "this page"} to ${what}?`,
      detail: "Navigator remembers your answer for this site until you quit.",
      buttons: ["Allow", "Don't Allow"],
      defaultId: 1,
      cancelId: 1,
    }).then((r) => {
      if (left.signal.aborted) answers.delete(key);
      if (contents && !contents.isDestroyed()) {
        contents.off("did-start-navigation", onNavigate);
        contents.off("destroyed", onGone);
      }
      return r.response === 0 && !left.signal.aborted;
    }));
  }
  if (!(await answers.get(key))) return false;
  if (permission === "media") {
    for (const type of details.mediaTypes || []) {
      if (!(await systemPreferences.askForMediaAccess(type === "video" ? "camera" : "microphone"))) return false;
    }
  }
  return true;
}

function installPermissions(ses) {
  ses.setPermissionRequestHandler((contents, permission, callback, details) => {
    decide(contents, permission, details || {}).then(callback, () => callback(false));
  });
  // Notification.permission is read synchronously, so it must not claim "granted".
  ses.setPermissionCheckHandler((_contents, permission) => permission !== "notifications");
  ses.setDisplayMediaRequestHandler(
    (_request, callback) => {
      desktopCapturer.getSources({ types: ["screen"] }).then(
        (sources) => callback(sources[0] ? { video: sources[0] } : {}),
        () => callback({})
      );
    },
    { useSystemPicker: true }
  );
}

module.exports = { installPermissions };
