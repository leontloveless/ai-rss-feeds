import { filterDirectory, requestUrlFor } from "./search.js";
import { makeOpml } from "./export.js";

const byId = id => document.getElementById(id);
let noticeTimer;
function notify(message) {
  const status = byId("copy-status");
  clearTimeout(noticeTimer);
  status.textContent = message;
  noticeTimer = setTimeout(() => { status.textContent = ""; }, 3500);
}

for (const button of document.querySelectorAll("[data-copy]")) {
  button.hidden = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.address);
      window.trackFeedEvent?.("feed_copy");
      notify("Feed address copied. Paste it into your reader.");
    } catch {
      notify("Copy unavailable. Open the feed and copy its address.");
    }
  });
}

function download(items, scope) {
  if (!items.length) return;
  try {
    const xml = makeOpml(items, `AI RSS Feeds — ${scope}`);
    const url = URL.createObjectURL(new Blob([xml], { type: "application/xml;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `feeds-${scope}-${items.length}.opml`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  } catch {
    notify("Export failed. Check your selection and try again.");
  }
}

// Store only identifiers in this tab. Use the current directory for titles and URLs,
// so a subscription that has been paused or removed cannot enter a later export.
function enableSelection(rows, catalog) {
  const key = "ai-rss-feeds.selection";
  const panel = byId("selection");
  const list = byId("picked-list");
  const boxes = rows.flatMap(row => [...row.querySelectorAll(".pick input")]);
  const selected = new Set();
  function render() {
    for (const box of boxes) box.checked = selected.has(box.value);
    panel.hidden = !selected.size;
    if (!selected.size) panel.querySelector("details").open = false;
    byId("picked-count").textContent = selected.size;
    byId("download-selection").querySelector("span").textContent = `Download ${selected.size} selected (OPML)`;
    list.replaceChildren();
    for (const slug of selected) {
      const item = document.createElement("li");
      item.textContent = catalog[slug].title;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.className = "text-button";
      remove.setAttribute("aria-label", `Remove ${catalog[slug].title}`);
      remove.addEventListener("click", () => {
        selected.delete(slug);
        save();
        (panel.hidden ? byId("directory-title") : panel.querySelector("summary")).focus();
      });
      item.append(remove);
      list.append(item);
    }
  }
  function save() {
    try { sessionStorage.setItem(key, JSON.stringify([...selected])); }
    catch { notify("Storage is unavailable. Download your selection before leaving this page."); }
    render();
  }
  function restore() {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      if (Array.isArray(value)) {
        selected.clear();
        for (const slug of value) if (typeof slug === "string" && Object.hasOwn(catalog, slug)) selected.add(slug);
      }
    } catch { /* In-memory selection remains usable if browser storage is unavailable. */ }
    render();
  }
  for (const box of boxes) {
    box.parentElement.hidden = false;
    box.addEventListener("change", () => {
      if (box.checked) selected.add(box.value);
      else selected.delete(box.value);
      save();
    });
  }
  byId("clear-selection").addEventListener("click", () => {
    selected.clear();
    save();
    byId("directory-title").focus();
  });
  byId("download-selection").addEventListener("click", () => download([...selected].map(slug => catalog[slug]), "selected"));
  window.addEventListener("pageshow", restore);
  restore();
}

function enableDirectory() {
  const input = byId("search");
  const form = byId("feed-search");
  const list = byId("feed-list");
  const rows = [...list.children];
  const filters = [...document.querySelectorAll("[data-filter]")];
  const facets = [...document.querySelectorAll(".facets select")];
  const catalog = JSON.parse(byId("catalog").textContent);
  const editorial = document.querySelector(".front-page");
  const topicUpdates = document.querySelector(".topic-updates");
  const request = byId("request");
  const requestBase = request.href;
  const resultExport = byId("download-results");
  const allExport = byId("download-all");
  const results = byId("results");
  const clear = byId("reset");
  const empty = byId("no-results");
  const params = new URLSearchParams(location.search);
  const topic = params.get("topic");
  if (topic && byId("topic")) byId("topic").value = topic;
  let type = "";
  let matches = [];
  let noMatchTimer;

  function update() {
    const query = input.value.trim();
    const active = Boolean(type || query || facets.some(select => select.value));
    const options = Object.fromEntries(facets.map(({ id, value }) => [id, value]));
    const visible = filterDirectory(rows, query, { ...options, type });
    const shown = new Set(visible);
    for (const row of rows) row.hidden = !shown.has(row);
    visible.forEach((row, index) => {
      if (list.children[index] !== row) list.insertBefore(row, list.children[index]);
    });
    matches = visible.map(row => catalog[row.dataset.slug]).filter(Boolean);
    if (editorial) editorial.hidden = Boolean(query);
    if (topicUpdates) topicUpdates.hidden = active;
    const found = visible.length;
    results.textContent = `${found} ${found === 1 ? "feed" : "feeds"}`;
    clear.hidden = !active;
    empty.hidden = found > 0;
    allExport.hidden = active;
    resultExport.hidden = !active || !matches.length;
    resultExport.querySelector("span").textContent = `Download ${matches.length} ${matches.length === 1 ? "result" : "results"} (OPML)`;
    request.href = !found ? requestUrlFor(query, requestBase) : requestBase;
    for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === type));
    clearTimeout(noMatchTimer);
    if (!found && query) {
      noMatchTimer = setTimeout(() => window.trackFeedEvent?.("search_no_results"), 800);
    }
  }
  function reset() {
    input.value = "";
    if (topic && byId("topic")) {
      const url = new URL(location.href);
      url.searchParams.delete("topic");
      history.replaceState(history.state, "", url);
    }
    type = "";
    for (const select of facets) select.value = "";
    update();
  }
  for (const button of filters) {
    button.addEventListener("click", () => {
      type = button.dataset.filter;
      update();
    });
  }
  for (const select of facets) select.addEventListener("change", update);
  input.addEventListener("input", update);
  form.addEventListener("submit", event => {
    event.preventDefault();
    update();
    byId("directory-title").focus();
    byId("directory").scrollIntoView({ block: "start" });
  });
  resultExport.addEventListener("click", () => download(matches, "results"));
  clear.addEventListener("click", () => {
    reset();
    input.focus();
  });
  document.querySelector('a[href="#topics"]')?.addEventListener("click", reset);
  window.addEventListener("pageshow", update);
  enableSelection(rows, catalog);
  update();
  form.hidden = false;
  document.querySelector(".directory-controls").hidden = false;
}

if (byId("feed-list")) enableDirectory();
