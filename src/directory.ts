import { health } from "./feed-health.js";
import { rawFeedUrl } from "./subscription.js";
import { topics } from "./topics.js";
import type { directoryMetadata } from "./directory-metadata.js";
import type { FeedMediaType, Snapshot } from "./types.js";

export const repository = "https://github.com/leontloveless/ai-rss-feeds";
export const requestUrl = repository + "/issues/new?template=new_feed.yml";
export type Topic = typeof topics[number];

export interface Entry {
  title: string;
  link: string;
  date?: string;
  month?: string;
  excerpt?: string;
}

export interface Source extends ReturnType<typeof directoryMetadata> {
  slug: string;
  title: string;
  label: string;
  description: string;
  url?: string;
  paused: boolean;
  rss: string;
  address: string;
  mediaType?: FeedMediaType;
  xml?: string;
  upstream?: string;
  prereleases?: boolean;
  entries: Entry[];
  snapshot?: Snapshot | null;
}

export function esc(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function sourcePath(slug: string) {
  return `sources/${slug}/`;
}

export function hasFeed(source: Source) {
  return !source.paused && (source.provider === "Publisher" || Boolean(source.xml));
}

export function group(topic: Topic, sources: Source[]) {
  return sources.filter(source => hasFeed(source) && Object.hasOwn(topic.feeds, source.slug));
}

export function memberships(slug: string) {
  return topics.filter(topic => Object.hasOwn(topic.feeds, slug));
}

export function feedFormat(source: Source) {
  return source.mediaType === "application/atom+xml" ? "Atom" : "RSS";
}

export function originLabel(source: Source) {
  if (source.provider === "Publisher") return "Publisher " + feedFormat(source);
  if (source.provider === "GitHub") return source.prereleases ? "GitHub · Includes prereleases" : "GitHub · Stable only";
  return source.upstream ? "RSS mirror" : "Generated";
}

export function rssLink(source: Source, prefix: string) {
  return source.provider === "Publisher" ? source.rss : prefix + source.rss;
}

export function exportItem(source: Source) {
  return { title: source.title, feed: source.address, source: source.url };
}

export function renderDate(date?: string, showYear = true): string {
  if (!date || !Number.isFinite(Date.parse(date))) return "";
  const label = new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", year: showYear ? "numeric" : undefined, timeZone: "UTC",
  }).format(new Date(date));
  return `<time datetime="${esc(date)}">${label}</time>`;
}

export function period(month?: string) {
  if (!month || !/^\d{4}-(0[1-9]|1[012])$/.test(month)) return "";
  const label = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(month + "-01"));
  return `<time datetime="${month}">${label}</time>`;
}

export function timing(source: Source) {
  const stats = health(source.snapshot, source.entries);
  const month = source.entries.map(item => item.month ?? "").sort().at(-1);
  const days = (stats.median ?? 0) / 86_400_000;
  const cadence = !days ? "" : days < 1 ? "Under a day" : days < 1.5 ? "About a day" : `About ${Math.round(days)} days`;
  return { ...stats, latestLabel: renderDate(stats.latest) || period(month), cadence };
}

const paths = {
  copy: '<rect x="8" y="8" width="12" height="13" rx="1.5"/><path d="M15 5V3H3v13h2"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/>',
  search: '<circle cx="10" cy="10" r="7"/><path d="m15.5 15.5 6 6"/>',
  external: '<path d="M6 18 18 6M6 6h12v12"/>',
  arrow: '<path d="M3 12h17m-6-6 6 6-6 6"/>',
  rss: '<circle cx="5" cy="19" r="2" stroke="none" fill="currentColor"/><path d="M3 11a10 10 0 0 1 10 10M3 4a17 17 0 0 1 17 17" stroke-width="3"/>',
};

export function icon(name: keyof typeof paths) {
  return `<svg class="icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">${paths[name]}</svg>`;
}

export function rssActions(source: Source, prefix: string): string {
  if (!hasFeed(source)) return "";
  const href = esc(rssLink(source, prefix));
  const title = esc(source.title);
  const format = feedFormat(source);
  return `<span class="rss-actions">
    <a class="rss-link" href="${href}" aria-label="Open ${format} for ${title}">${format}</a>
    <button class="copy-button" type="button" data-copy="${href}" data-address="${esc(source.address)}" aria-label="Copy ${format} for ${title}" hidden>${icon("copy")}<span>Copy</span></button>
  </span>`;
}

function row(source: Source, prefix: string) {
  const { delayed, quiet, latestLabel, cadence } = timing(source);
  const groups = memberships(source.slug);
  const warning = source.paused ? "Subscriptions paused" : !hasFeed(source) ? "Unavailable"
    : delayed ? "Update delayed" : quiet ? "No recent entries" : "";
  const properties = {
    slug: source.slug, type: source.type, provider: source.provider, language: source.language,
    topics: groups.map(t => t.id).join(" "), aliases: [source.label, ...source.aliases].join("|"),
    search: [source.description, ...groups.map(t => t.title)].join(" "), title: source.title,
    source: source.url, feed: hasFeed(source) ? source.address : undefined,
    raw: source.xml ? rawFeedUrl(source.slug) : undefined,
    local: source.xml ? source.rss : undefined, upstream: source.upstream,
  };
  const attrs = Object.entries(properties).filter(([, val]) => val)
    .map(([key, val]) => `data-${key}="${esc(val!)}"`).join(" ");
  const name = source.type === "Release" ? source.label : source.title;
  const meta = [source.type, originLabel(source), source.language].join(" · ");
  return `<li class="feed-row" ${attrs}>
    ${hasFeed(source) ? `<label class="pick" hidden>
      <input type="checkbox" aria-label="Select ${esc(name)} for OPML" value="${source.slug}">
    </label>` : ""}
    <div class="feed-info">
      <a class="feed-title" href="${prefix}${sourcePath(source.slug)}">${esc(name)}</a>
      <p>${esc(meta)}</p>
    </div>
    <div class="recency">
      ${latestLabel ? `<span>Latest ${latestLabel}</span>` : "<span>Date unavailable</span>"}
      ${warning ? `<span class="warning">${warning}</span>` : cadence ? `<span>${cadence} between posts</span>` : ""}
    </div>
    ${rssActions(source, prefix)}
  </li>`;
}

function selectFilter(id: string, name: string, values: string[][]) {
  return `<label><span class="visually-hidden">${name}</span>
    <select id="${id}" aria-controls="feed-list">
      <option value="">All ${name.toLowerCase()}</option>
      ${values.map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join("")}
    </select></label>`;
}

export function searchBox() {
  return `<form id="feed-search" role="search" hidden>
    <label for="search" class="visually-hidden">Search feeds</label>
    ${icon("search")}
    <input id="search" type="search" placeholder="Name, topic or URL" autocomplete="off" autocapitalize="none" spellcheck="false" aria-controls="feed-list">
    <button class="button button-accent" type="submit">Search</button>
  </form>`;
}

export function directory(sources: Source[], catalog: Source[], topic?: Topic) {
  const prefix = topic ? "../../" : "";
  const active = sources.filter(hasFeed);
  const typeNames: Record<string, string> = {
    Blog: "Blogs", News: "News", Release: "Releases", Video: "Video", Podcast: "Podcasts", Changelog: "Changelogs",
  };
  const types = ["", ...Object.keys(typeNames).filter(type => sources.some(source => source.type === type))];
  const all = sources.length;
  const providerOptions = [...new Set(sources.map(source => source.provider))].sort().map(value => [value, value]);
  const languages = [...new Set(sources.flatMap(s => s.language.split(" & ")))].sort().map(value => [value, value]);
  const topicOptions = topics.filter(t => group(t, sources).length).map(t => [t.id, t.title]);
  const exportable = Object.fromEntries(catalog.filter(hasFeed).map(source => [source.slug, exportItem(source)]));
  return `<section class="directory" id="directory" aria-labelledby="directory-title">
    <div class="section-heading">
      <h2 id="directory-title" tabindex="-1">${topic ? "Choose a feed" : "Feed directory"}</h2>
      <span id="results" role="status">${all} feeds</span>
      <div class="exports">
        <a id="download-all" class="button button-outline" href="feeds.opml" download="${topic?.id ?? "feeds"}.opml">${icon("download")}Download ${topic ? "" : "all "}${active.length} feeds (OPML)</a>
        <button id="download-results" class="button button-outline" hidden>${icon("download")}<span></span></button>
      </div>
    </div>
    <div class="directory-controls" hidden>
      <div class="filter-list" role="group" aria-label="Content type">
        ${types.map(type => `<button type="button" class="filter" data-filter="${type}" aria-controls="feed-list" aria-pressed="${!type}">${typeNames[type] ?? "All feeds"}</button>`).join("")}
      </div>
      <div class="facets">
        ${topic ? "" : selectFilter("topic", "Topics", topicOptions)}
        ${providerOptions.length > 1 ? selectFilter("provider", "Providers", providerOptions) : ""}
        ${languages.length > 1 ? selectFilter("language", "Languages", languages) : ""}
        <button class="text-button" id="reset" hidden>Clear filters</button>
      </div>
    </div>
    <div id="selection" hidden>
      <details>
        <summary><span id="picked-count" aria-live="polite"></span> selected</summary>
        <ul id="picked-list"></ul>
      </details>
      <button class="text-button" id="clear-selection">Clear selection</button>
      <button id="download-selection" class="button button-accent">${icon("download")}<span>Download selected (OPML)</span></button>
    </div>
    <ul class="feed-list" id="feed-list">${sources.map(source => row(source, prefix)).join("\n")}</ul>
    <div id="no-results" class="empty-state" hidden>
      <h3>No matching feeds</h3>
      <p>Try a shorter name, clear the filters, or request a new source.</p>
      ${topic ? '<a class="back-link" href="../../#search">Search the full directory</a>' : ""}
      <a class="button button-accent" id="request" href="${requestUrl}" data-event="feed_request" rel="noreferrer">Request a feed ${icon("external")}</a>
      <p>Requests are public and require a GitHub account. Review the URL before submitting.</p>
    </div>
    <script type="application/json" id="catalog">${JSON.stringify(exportable).replaceAll("<", "\\u003c")}</script>
  </section>`;
}
