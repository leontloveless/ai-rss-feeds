import { esc, hasFeed, mark, memberships, renderDate, sourcePath, type Entry, type Source } from "./directory.js";
import { icon } from "./icons.js";

interface Story { entry: Entry; source: Source }
const limit = 12;
const compactLimit = 4;
const scopes = [
  ["tech", "AI & tech"],
  ["all", "All sources"],
  ["articles", "Articles"],
  ["releases", "Releases"],
] as const;

// Use a single dated item per source. The directory retains entries with
// unknown or month-only dates, which have no trustworthy place in a timeline.
export function newestBySource(sources: Source[]): Story[] {
  const candidates: Story[] = [];
  for (const source of sources.filter(hasFeed)) {
    const entry = source.entries.filter(item => item.date).sort((a, b) => b.date!.localeCompare(a.date!))[0];
    if (entry) candidates.push({ source, entry });
  }
  candidates.sort((a, b) => b.entry.date!.localeCompare(a.entry.date!));
  const seen = new Set<string>();
  return candidates.filter(({ entry }) => {
    if (seen.has(entry.link)) return false;
    seen.add(entry.link);
    return true;
  });
}

function story({ entry, source }: Story, prefix: string, groups: string[], visible: boolean, firstOfDay: boolean, beyondPreview: boolean) {
  const publisher = source.label;
  const version = source.type === "Release"
    ? entry.title.toLowerCase().startsWith(source.label.toLowerCase() + " ")
      ? entry.title.slice(source.label.length + 1) : entry.title
    : "";
  const excerpt = version && entry.excerpt && !/^release date|^see the changelog/i.test(entry.excerpt)
    ? entry.excerpt : undefined;
  const label = excerpt && version.length < 27 ? `${publisher} ${version}` : publisher;
  const headline = excerpt ?? (version ? `${publisher} ${version}` : entry.title);
  return `<li data-scopes="${groups.join(" ")}"${visible ? "" : " hidden"}${firstOfDay ? " data-day-start" : ""}${beyondPreview ? " data-beyond-preview" : ""}>
    ${renderDate(entry.date, false)}
    <div class="story-meta">
      <a href="${prefix}${sourcePath(source.slug)}">${mark(source, prefix)}<span>${esc(label)}</span></a>
    </div>
    <a class="story-title" href="${esc(entry.link)}" title="${esc(headline)}">${esc(headline)}</a>
  </li>`;
}

export function latestPanel(sources: Source[], prefix = "") {
  const items = newestBySource(sources);
  if (!items.length) return "";
  // Keep one release per UTC day in the mixed technology view. The
  // Releases view always includes the latest version from each project.
  const releaseDays = new Set<string>();
  const technology = items.filter(({ source, entry }) => {
    if (prefix || !memberships(source.slug).some(topic => topic.id !== "finance")) return false;
    if (source.type !== "Release") return true;
    const day = entry.date!.slice(0, 10);
    if (releaseDays.has(day)) return false;
    releaseDays.add(day);
    return true;
  });
  const collections = {
    tech: technology.slice(0, limit),
    all: items.slice(0, limit),
    articles: items.filter(({ source }) => ["Blog", "News"].includes(source.type)).slice(0, limit),
    releases: items.filter(({ source }) => source.type === "Release").slice(0, limit),
  };
  const available = scopes.filter(([id]) => {
    const group = collections[id];
    if (!group.length) return false;
    return id === "tech" || id === "all" || group.length !== collections.all.length ||
      group.some((item, index) => item !== collections.all[index]);
  });
  const [initial] = available[0];
  let previousDay = "";
  let visibleCount = 0;
  const cards = items.map(item => {
    const groups = available.filter(([id]) => collections[id].includes(item)).map(([id]) => id);
    if (!groups.length) return "";
    const visible = groups.includes(initial);
    const day = item.entry.date!.slice(0, 10);
    const firstOfDay = visible && previousDay !== day;
    if (visible) {
      previousDay = day;
      visibleCount++;
    }
    return story(item, prefix, groups, visible, firstOfDay, visible && visibleCount > compactLimit);
  });
  return `<section id="updates" class="latest" aria-labelledby="latest-title" data-compact-limit="${compactLimit}" data-initial>
    <div class="latest-heading">
      <h2 id="latest-title">Latest updates</h2>
      ${available.length > 1 ? `<label class="latest-scope">
        <select id="update-scope" disabled aria-label="Updates from" aria-controls="story-list">
          ${available.map(([id, title]) => `<option value="${id}">${title}</option>`).join("")}
        </select>${icon("down")}
      </label>` : ""}
    </div>
    <ul id="story-list">${cards.join("")}</ul>
    <div class="story-tools">
      <button class="text-button" id="more-stories" aria-controls="story-list" aria-expanded="false" disabled${visibleCount > compactLimit ? "" : " hidden"}>
        <span>Show all ${visibleCount} updates</span>${icon("down")}
      </button>
      <a href="#directory">Browse feeds ${icon("arrow")}</a>
    </div>
  </section>`;
}
