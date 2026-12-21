import { filterDirectory, requestUrlFor } from "./search.js";
import { makeOpml } from "./export.js";

const byId = id => document.getElementById(id);
let noticeTimer;
function notify(message) {
  const status = byId("error-status");
  clearTimeout(noticeTimer);
  status.textContent = message;
  noticeTimer = setTimeout(() => { status.textContent = ""; }, 3500);
}

const menu = byId("nav-toggle");
const nav = byId("main-nav");
const popovers = [...document.querySelectorAll("[data-popover]")];
function dismiss(panel, focus = false) {
  panel.open = false;
  if (focus) panel.querySelector("summary").focus();
}

menu.disabled = false;
menu.addEventListener("click", () => {
  menu.setAttribute("aria-expanded", String(menu.getAttribute("aria-expanded") !== "true"));
});
function closeOutside(event) {
  const followingLink = event.type === "click" && event.target.closest("a");
  for (const panel of popovers) {
    if (panel.open && (!event.composedPath().includes(panel) || followingLink)) dismiss(panel);
  }
  if (!menu.contains(event.target) && (!nav.contains(event.target) || followingLink)) {
    menu.setAttribute("aria-expanded", "false");
  }
}
document.addEventListener("click", closeOutside);
document.addEventListener("focusin", closeOutside);
for (const panel of popovers) {
  panel.addEventListener("toggle", () => {
    if (panel.open) panel.querySelector(".popover").scrollIntoView({ block: "nearest" });
  });
}
document.addEventListener("keydown", event => {
  if (event.key !== "Escape") return;
  const panel = popovers.find(item => item.open);
  if (panel) dismiss(panel, true);
  else if (menu.getAttribute("aria-expanded") === "true") {
    menu.setAttribute("aria-expanded", "false");
    menu.focus();
  }
});

for (const button of document.querySelectorAll("[data-copy]")) {
  let timeout;
  const label = button.querySelector("span");
  const original = label.textContent;
  button.disabled = false;
  button.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.address);
      window.trackFeedEvent?.("feed_copy");
      clearTimeout(timeout);
      label.textContent = "Copied";
      button.classList.add("copied");
      byId("copy-status").textContent = "";
      byId("copy-status").textContent = "Feed address copied.";
      timeout = setTimeout(() => {
        label.textContent = original;
        button.classList.remove("copied");
      }, 2200);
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
  const details = panel.querySelector("details");
  const list = byId("picked-list");
  const boxes = rows.flatMap(row => [...row.querySelectorAll(".pick input")]);
  const all = byId("pick-all");
  const outside = byId("outside-results");
  const selected = new Set();
  const toggle = byId("select-mode");
  const exportSelection = byId("download-selection");
  let selecting = false;
  toggle.disabled = false;
  toggle.addEventListener("click", () => {
    selecting = !selecting;
    save();
  });
  function matching() {
    return boxes.filter(box => !box.closest(".feed-row").hidden);
  }
  function updateAll() {
    const visible = matching();
    const count = visible.filter(box => selected.has(box.value)).length;
    all.disabled = !visible.length;
    all.checked = count > 0 && count === visible.length;
    all.indeterminate = count > 0 && count < visible.length;
    all.parentElement.querySelector("span").textContent = all.checked ? "Deselect all" : "Select all";
    const hidden = selected.size - count;
    outside.hidden = !hidden;
    outside.textContent = `Includes ${hidden} ${hidden === 1 ? "feed" : "feeds"} outside these results.`;
  }
  all.addEventListener("change", () => {
    for (const box of matching()) {
      if (all.checked) selected.add(box.value);
      else selected.delete(box.value);
    }
    save();
  });
  function render() {
    for (const box of boxes) {
      box.parentElement.hidden = !selecting;
      box.checked = selected.has(box.value);
    }
    toggle.setAttribute("aria-pressed", String(selecting));
    toggle.querySelector("span").textContent = selecting ? "Done"
      : selected.size ? `Select feeds (${selected.size})` : "Select feeds";
    panel.hidden = !selecting;
    if (!selecting || !selected.size) details.open = false;
    details.hidden = !selected.size;
    updateAll();
    exportSelection.disabled = !selected.size;
    byId("picked-count").textContent = `${selected.size} selected`;
    list.replaceChildren();
    for (const slug of selected) {
      const item = document.createElement("li");
      item.textContent = catalog[slug].label;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "Remove";
      remove.className = "text-button";
      remove.setAttribute("aria-label", `Remove ${catalog[slug].label}`);
      remove.addEventListener("click", () => {
        const index = [...list.children].indexOf(item);
        selected.delete(slug);
        save();
        const next = list.children[index] ?? list.lastElementChild;
        (next?.querySelector("button") ?? (all.disabled ? toggle : all)).focus();
      });
      item.append(remove);
      list.append(item);
    }
  }
  function save() {
    try {
      sessionStorage.setItem(key, JSON.stringify([...selected]));
      sessionStorage.setItem(key + ".mode", String(selecting));
    }
    catch { notify("Storage is unavailable. Download your selection before leaving this page."); }
    render();
  }
  function restore() {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) ?? "[]");
      selecting = sessionStorage.getItem(key + ".mode") === "true";
      if (Array.isArray(value)) {
        selected.clear();
        for (const slug of value) if (typeof slug === "string" && Object.hasOwn(catalog, slug)) selected.add(slug);
      }
    } catch { /* In-memory selection remains usable if browser storage is unavailable. */ }
    render();
  }
  for (const box of boxes) {
    box.addEventListener("change", () => {
      if (box.checked) selected.add(box.value);
      else selected.delete(box.value);
      save();
    });
  }
  byId("clear-selection").addEventListener("click", () => {
    selected.clear();
    save();
    (all.disabled ? toggle : all).focus();
  });
  exportSelection.addEventListener("click", () => download([...selected].map(slug => catalog[slug]), "selected"));
  window.addEventListener("pageshow", restore);
  restore();
  return updateAll;
}

function enableUpdates() {
  const panel = byId("updates");
  const scope = byId("update-scope");
  const toggle = byId("more-stories");
  const rows = [...byId("story-list").children];
  const compact = matchMedia("(max-width: 959px)");
  const preview = Number(panel.dataset.compactLimit);
  let expanded = false;
  function render() {
    const filter = scope?.value ?? "all";
    let count = 0;
    let previousDay = "";
    for (const item of rows) {
      const included = item.dataset.scopes.split(" ").includes(filter);
      if (included) count++;
      item.hidden = !included || (compact.matches && !expanded && count > preview);
      const day = item.querySelector("time").dateTime.slice(0, 10);
      item.toggleAttribute("data-day-start", !item.hidden && day !== previousDay);
      if (!item.hidden) previousDay = day;
    }
    toggle.hidden = !compact.matches || count <= preview;
    toggle.setAttribute("aria-expanded", String(expanded));
    toggle.querySelector("span").textContent = expanded ? "Show fewer" : `Show all ${count} updates`;
  }
  if (scope) {
    scope.disabled = false;
    scope.addEventListener("change", () => {
      expanded = false;
      render();
    });
  }
  toggle.addEventListener("click", () => {
    expanded = !expanded;
    render();
    if (!expanded) byId("updates").scrollIntoView({ block: "start" });
  });
  function adapt() {
    // Keep keyboard traversal in the same order as the visible columns.
    const layout = panel.parentElement;
    if (compact.matches && layout.firstElementChild !== panel) layout.prepend(panel);
    if (!compact.matches && layout.lastElementChild !== panel) layout.append(panel);
    render();
  }
  compact.addEventListener("change", adapt);
  window.addEventListener("pageshow", adapt);
  adapt();
  panel.removeAttribute("data-initial");
  toggle.disabled = false;
}

function enableDirectory() {
  const input = byId("search");
  const form = byId("feed-search");
  const list = byId("feed-list");
  const rows = [...list.children];
  const filters = [...document.querySelectorAll("[data-filter]")];
  const facets = [...document.querySelectorAll(".facets select")];
  const appliedFilters = facets.map(select => byId(`remove-${select.id}`));
  const catalog = JSON.parse(byId("catalog").textContent);
  const advanced = document.querySelector(".facets");
  const updates = byId("updates");
  if (updates) enableUpdates();
  const updateSelection = enableSelection(rows, catalog);
  const request = byId("request");
  const requestBase = request.href;
  const resultExport = byId("download-results");
  const allExport = byId("download-all");
  const results = byId("results");
  const clear = byId("reset");
  const empty = byId("no-results");
  const topic = new URLSearchParams(location.search).get("topic");
  const topicFilter = byId("topic");
  if (topic && topicFilter) topicFilter.value = topic;
  let type = "";
  let matches = [];
  let noMatchTimer;

  function syncLocation() {
    const latest = location.hash === "#updates" && updates && !updates.hidden;
    for (const link of nav.querySelectorAll('a[href^="#"]')) {
      if (link.hash === (latest ? "#updates" : "#directory")) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
    }
  }
  window.addEventListener("hashchange", syncLocation);

  function update() {
    const query = input.value.trim();
    const applied = facets.filter(select => select.value);
    const active = Boolean(type || query || applied.length);
    const options = Object.fromEntries(facets.map(({ id, value }) => [id, value]));
    const visible = filterDirectory(rows, query, { ...options, type });
    const shown = new Set(visible);
    for (const row of rows) row.hidden = !shown.has(row);
    visible.forEach((row, index) => {
      if (list.children[index] !== row) list.insertBefore(row, list.children[index]);
    });
    matches = visible.map(row => catalog[row.dataset.slug]).filter(Boolean);
    updateSelection();
    byId("clear-query").hidden = !input.value;
    form.querySelector("kbd").hidden = Boolean(input.value);
    if (updates) updates.hidden = Boolean(query);
    syncLocation();
    if (advanced) {
      const counter = byId("filter-count");
      counter.textContent = applied.length;
      counter.hidden = !applied.length;
      byId("reset-facets").disabled = !applied.length;
      clear.hidden = applied.length < 2;
      facets.forEach((select, index) => {
        const button = appliedFilters[index];
        button.hidden = !select.value;
        if (!select.value) return;
        const label = select.selectedOptions[0].textContent;
        button.querySelector("span").textContent = label;
        button.setAttribute("aria-label", `Remove filter: ${label}`);
      });
    }
    const found = visible.length;
    results.textContent = `${found} ${found === 1 ? "feed" : "feeds"}`;
    clear.parentElement.hidden = !applied.length;
    empty.hidden = found > 0;
    allExport.hidden = active;
    resultExport.hidden = !active || !matches.length;
    resultExport.querySelector("span").textContent = `Export OPML (${matches.length})`;
    request.href = !found ? requestUrlFor(query, requestBase) : requestBase;
    for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === type));
    clearTimeout(noMatchTimer);
    if (!found && query) {
      noMatchTimer = setTimeout(() => window.trackFeedEvent?.("search_no_results"), 800);
    }
  }
  function reset() {
    input.value = "";
    type = "";
    resetFacets();
  }
  function resetFacets() {
    for (const select of facets) select.value = "";
    updateFacets();
  }
  function updateFacets() {
    if (topic && topicFilter) {
      const url = new URL(location.href);
      if (topicFilter.value) url.searchParams.set("topic", topicFilter.value);
      else url.searchParams.delete("topic");
      history.replaceState(history.state, "", url);
    }
    update();
  }
  for (const button of filters) {
    button.addEventListener("click", () => {
      type = button.dataset.filter;
      update();
    });
  }
  facets.forEach((select, index) => {
    select.addEventListener("change", updateFacets);
    appliedFilters[index].addEventListener("click", () => {
      select.value = "";
      updateFacets();
      (appliedFilters.find(button => !button.hidden) ?? advanced.querySelector("summary")).focus();
    });
  });
  input.addEventListener("input", update);
  form.addEventListener("submit", event => {
    event.preventDefault();
    update();
    byId("directory-title").focus();
    byId("directory").scrollIntoView({ block: "start" });
  });
  resultExport.addEventListener("click", () => download(matches, "results"));
  function clearQuery() {
    input.value = "";
    update();
    input.focus();
  }
  byId("clear-query").addEventListener("click", clearQuery);
  input.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.isComposing && input.value) {
      event.preventDefault();
      clearQuery();
    }
  });
  byId("clear-all").addEventListener("click", () => {
    reset();
    input.focus();
  });
  clear.addEventListener("click", () => {
    resetFacets();
    advanced?.querySelector("summary").focus();
  });
  byId("reset-facets")?.addEventListener("click", resetFacets);
  byId("apply-facets")?.addEventListener("click", () => dismiss(advanced, true));
  document.addEventListener("keydown", event => {
    if (event.key !== "/" || event.isComposing || event.metaKey || event.ctrlKey || event.altKey ||
        event.target.closest("input, select, textarea, [contenteditable]")) return;
    event.preventDefault();
    input.focus();
    input.select();
  });
  document.querySelector('a[href="#updates"]')?.addEventListener("click", () => {
    if (updates?.hidden) {
      input.value = "";
      update();
    }
  });
  window.addEventListener("pageshow", update);
  update();
  input.disabled = false;
  document.querySelector(".directory-controls").inert = false;
}

if (byId("feed-list")) enableDirectory();
