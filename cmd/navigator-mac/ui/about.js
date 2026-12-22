const params = new URLSearchParams(location.search);
const engines = {
  google: "https://www.google.com/search?q=",
  duckduckgo: "https://duckduckgo.com/?q=",
  bing: "https://www.bing.com/search?q=",
};
document.getElementById("agent").textContent = navigator.userAgent;
document.getElementById("engine").textContent =
  "This version displays pages with Chromium " + (params.get("chrome") || "") + " and supports current web standards and TLS 1.3 security.";
document.getElementById("search").addEventListener("submit", (event) => {
  event.preventDefault();
  const text = document.getElementById("q").value.trim();
  if (text) location.href = (engines[params.get("engine")] || engines.google) + encodeURIComponent(text);
});
