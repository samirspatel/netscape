// Privacy defaults for Navigator. No analytics, no crash uploads, no third-party
// tracking requests, and a conservative tracker block list that leaves page loads alone.
const { app, crashReporter, session } = require("electron");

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

function isTrackerHost(host) {
  return TRACKER_HOSTS.some((tracker) => host === tracker || host.endsWith("." + tracker));
}

function installPrivacyFilters(ses = session.defaultSession) {
  // Trackers are blocked as page ingredients only. Visiting one of these sites
  // on purpose still works.
  ses.webRequest.onBeforeRequest({ urls: ["*://*/*"] }, (details, callback) => {
    const blocked = details.resourceType !== "mainFrame" && isTrackerHost(hostOf(details.url));
    callback({ cancel: blocked });
  });

  ses.webRequest.onBeforeSendHeaders({ urls: ["*://*/*"] }, (details, callback) => {
    callback({ requestHeaders: { ...details.requestHeaders, DNT: "1", "Sec-GPC": "1" } });
  });
}

async function clearTransientBrowsingData(ses = session.defaultSession) {
  await ses.clearCache();
  await ses.clearStorageData({
    storages: ["shadercache", "serviceworkers", "cachestorage"],
  });
}

// Everything a site could have stored, at the user's explicit request.
async function clearPrivateData(ses = session.defaultSession) {
  await ses.clearStorageData();
  await ses.clearCache();
  await ses.clearAuthCache();
  await ses.clearHostResolverCache();
}

module.exports = {
  clearPrivateData,
  applyPrivacySwitches,
  installPrivacyFilters,
  clearTransientBrowsingData,
};
