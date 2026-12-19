// Local comparison builds only. All four layouts use the same live controls and data.
(() => {
  const layout = new URLSearchParams(location.search).get("layout");
  if (["b", "c", "d"].includes(layout)) document.documentElement.dataset.layout = layout;

  document.addEventListener("DOMContentLoaded", () => {
    if (window !== window.parent) {
      for (const link of document.links) {
        if (link.origin !== location.origin) {
          link.target = "_blank";
          link.relList.add("noopener");
        }
      }
    }
    if (layout !== "c" && layout !== "b") return;
    const list = document.getElementById("story-list");
    if (!list) return;
    const rows = [...list.children];
    function annotate() {
      let day = "";
      let count = 0;
      for (const row of rows) {
        const time = row.querySelector("time");
        const date = time.dateTime.slice(0, 10);
        row.removeAttribute("data-day");
        row.classList.remove("lead-story");
        if (row.hidden) continue;
        if (!count++) row.classList.add("lead-story");
        if (date !== day) row.dataset.day = time.textContent;
        day = date;
      }
    }
    annotate();
    document.getElementById("update-scope")?.addEventListener("change", annotate);
    document.getElementById("more-stories")?.addEventListener("click", annotate);
    matchMedia("(max-width: 959px)").addEventListener("change", annotate);
    window.addEventListener("pageshow", annotate);
  });
})();
