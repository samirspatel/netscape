const params = new URLSearchParams(location.search);
const realm = params.get("realm");
document.getElementById("message").textContent =
  "Enter a user name and password for " + (realm ? `"${realm}" at ` : "") + params.get("host") + ".";
document.getElementById("form").addEventListener("submit", (event) => {
  event.preventDefault();
  window.navigatorAPI.answerLogin({
    username: document.getElementById("user").value,
    password: document.getElementById("pass").value,
  });
});
const cancel = () => window.navigatorAPI.answerLogin(null);
document.getElementById("cancel").addEventListener("click", cancel);
addEventListener("keydown", (event) => event.key === "Escape" && cancel());
