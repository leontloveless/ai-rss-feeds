import { icon } from "./icons.js";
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
  mark?: string;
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

export function originLabel(source: Source, showPlatform = true) {
  if (source.provider === "Publisher") return "Publisher " + feedFormat(source);
  if (source.provider === "GitHub") {
    const policy = source.prereleases ? "Includes prereleases" : "Stable only";
    return showPlatform ? `GitHub · ${policy}` : policy;
  }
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

function selectFilter(id: string, name: string, values: string[][]) {
  return `<label><span>${name}</span>
    <select id="${id}" aria-controls="feed-list">
      <option value="">All ${name.toLowerCase()}</option>
      ${values.map(([value, label]) => `<option value="${esc(value)}">${esc(label)}</option>`).join("")}
    </select></label>`;
}


export function mark(source: Source, prefix: string) {
  const initial = Array.from(source.label)[0]?.toUpperCase() || "•";
  return `<span class="source-mark" aria-hidden="true">
    ${source.mark ? `<img src="${prefix}assets/marks/${esc(source.mark)}" width="36" height="36" alt="">` : esc(initial)}
  </span>`;
}

export function rssActions(source: Source, prefix: string): string {
  if (!hasFeed(source)) return "";
  const href = esc(rssLink(source, prefix));
  const title = esc(source.label);
  const format = feedFormat(source);
  return `<span class="rss-actions">
    <button class="copy-button" type="button" data-copy="${href}" data-address="${esc(source.address)}" title="Copy ${format} address" aria-label="Copy ${format} for ${title}" disabled>
      ${icon("copy")}${icon("check")}<span>Copy ${format}</span>
    </button>
    <a class="rss-link icon-link" href="${href}" aria-label="Open ${format} for ${title}" title="Open ${format} feed">${icon("external")}</a>
  </span>`;
}

function row(source: Source, prefix: string) {
  const { delayed, quiet, latestLabel } = timing(source);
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
  const name = source.label;
  const domain = source.url && new URL(source.url).hostname.replace(/^www\./, "");
  const context = source.provider === "GitHub" ? source.title : domain;
  const meta = [context, originLabel(source, false), source.language !== "English" && source.language].filter(Boolean);
  return `<li class="feed-row" ${attrs}>
    ${hasFeed(source) ? `<label class="pick" hidden>
      <input type="checkbox" aria-label="Select ${esc(name)} for OPML" value="${source.slug}">
    </label>` : ""}
    <a class="feed-info" href="${prefix}${sourcePath(source.slug)}" aria-label="${esc(name)}" aria-describedby="info-${source.slug}">
      ${mark(source, prefix)}
      <span class="feed-title">${esc(name)}</span>
      <span class="feed-meta" id="info-${source.slug}">${esc(meta.join(" · "))}</span>
    </a>
    <div class="recency">
      ${latestLabel ? `<span title="Latest entry"><span class="date-label">Latest </span>${latestLabel}</span>` : "<span>Date unavailable</span>"}
      ${warning ? `<span class="warning">${warning}</span>` : ""}
    </div>
    ${rssActions(source, prefix)}
  </li>`;
}

export function searchBox() {
  return `<form id="feed-search" role="search">
    <label for="search" class="visually-hidden">Search feeds</label>
    ${icon("search")}
    <input id="search" type="search" disabled placeholder="Search name, topic or URL" autocomplete="off" autocapitalize="none" spellcheck="false" aria-controls="feed-list" aria-keyshortcuts="/">
    <kbd aria-hidden="true">/</kbd>
    <button type="button" id="clear-query" class="icon-link" aria-label="Clear search" hidden>${icon("close")}</button>
  </form>`;
}

export function directory(sources: Source[], catalog: Source[], topic?: Topic) {
  const prefix = topic ? "../../" : "";
  const active = sources.filter(hasFeed);
  const typeNames: Record<string, string> = {
    Blog: "Blogs", News: "News", Release: "Releases", Video: "Video", Podcast: "Podcasts", Changelog: "Changelogs",
  };
  const types = ["", ...Object.keys(typeNames).filter(type => sources.some(source => source.type === type))];
  const providerOptions = [...new Set(sources.map(source => source.provider))].sort().map(value => [value, value]);
  const languages = [...new Set(sources.flatMap(s => s.language.split(" & ")))].sort().map(value => [value, value]);
  const topicOptions = topics.filter(t => group(t, sources).length).map(t => [t.id, t.title]);
  const exportable = Object.fromEntries(catalog.filter(hasFeed).map(source =>
    [source.slug, { ...exportItem(source), label: source.label }]));
  const facets = [
    { id: "topic", label: "Topics", options: topicOptions, enabled: !topic && topicOptions.length > 0 },
    { id: "provider", label: "Providers", options: providerOptions, enabled: providerOptions.length > 1 },
    { id: "language", label: "Languages", options: languages, enabled: languages.length > 1 },
  ].filter(facet => facet.enabled);
  return `<section class="directory" id="directory" aria-labelledby="directory-title">
    <div class="section-heading">
      <div class="section-label">
        <h2 id="directory-title" tabindex="-1">${topic ? "In this collection" : "Discover feeds"}</h2>
        <span id="results" role="status">${sources.length} feeds</span>
      </div>
      <div class="exports">
        <button class="button select-toggle" id="select-mode" aria-pressed="false" disabled>${icon("select")}<span>Select feeds</span></button>
        <a id="download-all" class="button button-outline" href="feeds.opml" download="${topic?.id ?? "feeds"}.opml" title="Download all ${active.length} subscriptions">${icon("download")}Export OPML (${active.length})</a>
        <button id="download-results" class="button button-outline" hidden>${icon("download")}<span></span></button>
      </div>
    </div>
    <div class="directory-controls" inert>
      <div class="filter-list" role="group" aria-label="Content type">
        ${types.map(type => `<button type="button" class="filter" data-filter="${type}" aria-label="${typeNames[type] ?? "All feeds"}" aria-controls="feed-list" aria-pressed="${!type}">${typeNames[type] ?? "All"}</button>`).join("")}
      </div>
      ${facets.length ? `<details class="facets" data-popover>
        <summary>${icon("filter")}<span class="filter-name">Filters</span><span id="filter-count" hidden></span></summary>
        <div class="filter-panel popover">
          ${facets.map(({ id, label, options }) => selectFilter(id, label, options)).join("")}
          <div><button class="text-button" id="reset-facets">Reset filters</button>
          <button class="button button-accent" id="apply-facets">Done</button></div>
        </div>
      </details>` : ""}
    </div>
    <div class="active-filters" hidden>
      ${facets.map(({ id }) => `<button class="applied-filter" id="remove-${id}" hidden><span></span>${icon("close")}</button>`).join("")}
      <button class="text-button" id="reset">Clear filters</button>
    </div>
    <div id="selection" hidden>
      <label class="pick-all" title="Select all matching feeds">
        <input type="checkbox" id="pick-all" aria-label="Select all matching feeds">
        <span>Select all</span><span class="pick-short" aria-hidden="true">All</span>
      </label>
      <details data-popover hidden>
        <summary><span id="picked-count" aria-live="polite"></span> ${icon("down")}</summary>
        <div class="popover">
          <p id="outside-results" hidden></p>
          <ul id="picked-list"></ul>
          <button class="text-button" id="clear-selection">Clear selection</button>
        </div>
      </details>
      <button id="download-selection" class="button button-accent">${icon("download")}<span>Export selected</span></button>
    </div>
    <ul class="feed-list" id="feed-list">${sources.map(source => row(source, prefix)).join("\n")}</ul>
    <div id="no-results" class="empty-state" hidden>
      <h3>No matching feeds</h3>
      <p>Try another name, clear the filters, or request a new source.</p>
      <div>
        <button class="button button-outline" id="clear-all">Start over</button>
        ${topic ? '<a class="back-link" href="../../#search">Search all feeds</a>' : ""}
        <a class="button button-accent" id="request" href="${requestUrl}" data-event="feed_request" rel="noreferrer">Request a feed ${icon("external")}</a>
      </div>
      <p>Requests are public and require a GitHub account. Review the URL before submitting.</p>
    </div>
    <script type="application/json" id="catalog">${JSON.stringify(exportable).replaceAll("<", "\\u003c")}</script>
  </section>`;
}
