const list = document.getElementById("list");

window.navigatorAPI.on("suggestions", ({ items, selected }) => {
  if (items) {
    list.textContent = "";
    for (const item of items) {
      const row = document.createElement("div");
      row.className = "row" + (item.search ? " search" : "");
      const main = document.createElement("b");
      main.textContent = item.search ? item.title : item.url;
      row.append(main);
      if (!item.search && item.title !== item.url) {
        const title = document.createElement("span");
        title.textContent = item.title;
        row.append(title);
      }
      // mousedown, because the list hides as soon as the location field blurs.
      row.addEventListener("mousedown", () => window.navigatorAPI.command("suggest-pick", item.url));
      list.append(row);
    }
  }
  [...list.children].forEach((row, index) => row.classList.toggle("active", index === selected));
});
