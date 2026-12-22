// Privacy defaults for Navigator. No analytics, no crash uploads, no third-party
// tracking cookies, and a conservative tracker block list that leaves page loads alone.
const { app, crashReporter, session, webContents } = require("electron");

const TRACKER_HOSTS = [
  "google-analytics.com",
  "googletagmanager.com",
  "googletagservices.com",
  "doubleclick.net",
  "googlesyndication.com",
  "googleadservices.com",
  "adservice.google.com",
  "facebook.net",
  "connect.facebook.net",
  "pixel.facebook.com",
  "scorecardresearch.com",
  "adnxs.com",
  "adsrvr.org",
  "taboola.com",
  "outbrain.com",
  "hotjar.com",
  "mixpanel.com",
  "segment.io",
  "segment.com",
  "amplitude.com",
  "newrelic.com",
  "nr-data.net",
  "quantserve.com",
  "chartbeat.com",
  "mouseflow.com",
  "crazyegg.com",
  "ads-twitter.com",
  "analytics.twitter.com",
  "bat.bing.com",
  "ads.yahoo.com",
  "amazon-adsystem.com",
  "criteo.com",
  "criteo.net",
  "moatads.com",
  "chartbeat.net",
];

function applyPrivacySwitches() {
  app.commandLine.appendSwitch("disable-breakpad");
  app.commandLine.appendSwitch("disable-sync");
  app.commandLine.appendSwitch("disable-domain-reliability");
  app.commandLine.appendSwitch("disable-background-networking");
  app.commandLine.appendSwitch("disable-client-side-phishing-detection");
  app.commandLine.appendSwitch("no-pings");
  app.commandLine.appendSwitch(
    "disable-features",
    [
      "InterestFeedContentSuggestions",
      "Translate",
      "MediaRouter",
      "DialMediaRouteProvider",
      "OptimizationHints",
      "AutofillServerCommunication",
      "CertificateTransparencyComponentUpdater",
      "SafeBrowsing",
    ].join(",")
  );
  crashReporter.start({
    uploadToServer: false,
    compress: true,
  });
}

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function siteKey(host) {
  const parts = String(host || "")
    .toLowerCase()
    .split(".")
    .filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  return parts.slice(-2).join(".");
}

function isTrackerHost(host) {
  return TRACKER_HOSTS.some((tracker) => host === tracker || host.endsWith("." + tracker));
}

function pageHost(details) {
  if (!details.webContentsId) return "";
  const contents = webContents.fromId(details.webContentsId);
  if (!contents || contents.isDestroyed()) return "";
  return hostOf(contents.getURL());
}

function isThirdParty(details) {
  const requestHost = hostOf(details.url);
  if (!requestHost) return false;
  if (details.url.startsWith("chrome-extension:")) return false;
  const first = pageHost(details) || hostOf(details.referrer || "");
  if (!first) return false;
  return siteKey(requestHost) !== siteKey(first);
}

function stripCookieHeaders(headers) {
  const next = { ...headers };
  for (const key of Object.keys(next)) {
    if (key.toLowerCase() === "cookie") delete next[key];
  }
  return next;
}

function stripSetCookie(headers) {
  const next = { ...headers };
  for (const key of Object.keys(next)) {
    if (key.toLowerCase() === "set-cookie") delete next[key];
  }
  return next;
}

function withPrivacyHeaders(headers) {
  const next = { ...headers };
  next.DNT = "1";
  next["Sec-GPC"] = "1";
  return next;
}

function shouldStripTrackingCookies(details) {
  const host = hostOf(details.url);
  return Boolean(host && isTrackerHost(host));
}

function installPrivacyFilters(ses = session.defaultSession) {
  ses.webRequest.onBeforeRequest({ urls: ["*://*/*"] }, (details, callback) => {
    const host = hostOf(details.url);
    if (host && isTrackerHost(host)) {
      callback({ cancel: true });
      return;
    }
    callback({});
  });

  ses.webRequest.onBeforeSendHeaders({ urls: ["*://*/*"] }, (details, callback) => {
    let headers = withPrivacyHeaders(details.requestHeaders || {});
    if (shouldStripTrackingCookies(details) || (isThirdParty(details) && isTrackerHost(hostOf(details.url)))) {
      headers = stripCookieHeaders(headers);
    }
    callback({ requestHeaders: headers });
  });

  ses.webRequest.onHeadersReceived({ urls: ["*://*/*"] }, (details, callback) => {
    if (shouldStripTrackingCookies(details)) {
      callback({ responseHeaders: stripSetCookie(details.responseHeaders || {}) });
      return;
    }
    callback({ responseHeaders: details.responseHeaders });
  });
}

async function clearTransientBrowsingData(ses = session.defaultSession) {
  await ses.clearCache();
  await ses.clearStorageData({
    storages: ["shadercache", "serviceworkers", "cachestorage"],
  });
}

module.exports = {
  applyPrivacySwitches,
  installPrivacyFilters,
  clearTransientBrowsingData,
};
