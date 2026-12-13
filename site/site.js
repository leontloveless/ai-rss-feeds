const edition = document.querySelector(".masthead-edition");
if (edition) {
  const checked = new Date(edition.dateTime);
  edition.textContent = checked.toLocaleDateString("en", { dateStyle: "full" });
  edition.hidden = false;
}

const search = document.querySelector("#search");
const searchForm = document.querySelector("#feed-search");
const controls = document.querySelector(".directory-controls");
const filters = Array.from(document.querySelectorAll("[data-filter]"));
const rows = Array.from(document.querySelectorAll(".feed-row"));
const results = document.querySelector("#results");
const empty = document.querySelector("#no-results");
const reset = document.querySelector("#reset");

if (controls) {
  const directoryTitle = document.querySelector("#directory-title");
  const topicId = new URLSearchParams(window.location.search).get("topic");
  const topic = Array.from(document.querySelectorAll("[data-topic]"))
    .find((section) => section.dataset.topic === topicId);
  const topicRows = topic
    ? rows.filter((row) => row.dataset.topics.split(" ").includes(topicId))
    : rows;

  if (topic) {
    directoryTitle.textContent = topic.querySelector("h3").textContent;
    document.querySelector("#clear-topic").hidden = false;
    for (const button of filters) {
      const kind = button.dataset.filter;
      const count = kind === "all" ? topicRows.length : topicRows.filter((row) => row.dataset.kind === kind).length;
      button.querySelector("span").textContent = count;
      button.hidden = count === 0;
    }
    for (const row of rows) row.hidden = !topicRows.includes(row);
  }

  let filter = "all";
  const update = () => {
    const terms = search.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
    let count = 0;
    for (const row of topicRows) {
      const match = (filter === "all" || row.dataset.kind === filter) &&
        terms.every((term) => row.dataset.search.includes(term));
      row.hidden = !match;
      if (match) count++;
    }
    results.textContent = `${count} ${count === 1 ? "feed" : "feeds"}`;
    empty.hidden = count > 0;
  };
  const selectFilter = (kind) => {
    filter = kind;
    for (const button of filters) button.setAttribute("aria-pressed", String(button.dataset.filter === kind));
    update();
  };
  for (const button of filters) button.addEventListener("click", () => selectFilter(button.dataset.filter));
  search.addEventListener("input", update);
  searchForm.addEventListener("submit", (event) => {
    event.preventDefault();
    directoryTitle.focus();
  });
  reset.addEventListener("click", () => {
    search.value = "";
    selectFilter("all");
    search.focus();
  });
  window.addEventListener("pageshow", update);
  update();
  searchForm.hidden = false;
  controls.hidden = false;
}

const copyStatus = document.querySelector("#copy-status");
let clearStatus;
for (const button of document.querySelectorAll("[data-copy]")) {
  button.hidden = false;
  button.addEventListener("click", async () => {
    clearTimeout(clearStatus);
    try {
      await navigator.clipboard.writeText(new URL(button.dataset.copy, document.baseURI).href);
      copyStatus.textContent = "RSS link copied.";
    } catch {
      copyStatus.textContent = "Copy unavailable. Open RSS to copy its address.";
    }
    clearStatus = setTimeout(() => { copyStatus.textContent = ""; }, 4000);
  });
}
