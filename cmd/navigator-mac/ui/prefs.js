const api = window.navigatorAPI;
const home = document.getElementById("home");
const engine = document.getElementById("engine");
const scrollbars = document.getElementById("scrollbars");

function showDefault(isDefault) {
  document.getElementById("default").disabled = isDefault;
  document.getElementById("default-note").textContent = isDefault ? "Navigator is the default browser." : "";
}

api.command("prefs-get").then((prefs) => {
  home.value = prefs.home;
  scrollbars.checked = prefs.classicScrollbars;
  showDefault(prefs.isDefault);
  for (const { key, name } of prefs.engines) engine.append(new Option(name, key, false, key === prefs.engine));
});

function setHome(value) {
  home.value = value;
  api.command("prefs-set", { home: value });
}
home.addEventListener("change", () => setHome(home.value));
engine.addEventListener("change", () => api.command("prefs-set", { engine: engine.value }));
document.getElementById("use-current").addEventListener("click", async () => {
  const { current } = await api.command("prefs-get");
  if (current) setHome(current);
});
document.getElementById("use-default").addEventListener("click", () => setHome("about:"));
scrollbars.addEventListener("change", () => api.command("prefs-set", { classicScrollbars: scrollbars.checked }));
document.getElementById("default").addEventListener("click", () => api.command("set-default-browser"));
// macOS asks the user itself, so look again when this window gets focus back.
addEventListener("focus", async () => showDefault((await api.command("prefs-get")).isDefault));
document.getElementById("clear").addEventListener("click", () => api.command("clear-private-data"));
