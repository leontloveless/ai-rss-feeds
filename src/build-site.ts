import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import RSSParser from "rss-parser";
import { catalogSlug } from "./feed-catalog.js";
import { readFeedConfig } from "./feed-config.js";
import { loadSnapshot } from "./snapshot.js";
import { health } from "./feed-health.js";
import { topics, topicPath } from "./topics.js";
import { subscriptionFor } from "./subscription.js";
import type { FeedConfig, FeedMediaType, Snapshot } from "./types.js";

const root = join(import.meta.dir, "..");
const assets = join(root, "site");
const output = join(root, "dist", "site");
const repository = "https://github.com/leontloveless/ai-rss-feeds";
const requestUrl = `${repository}/issues/new?template=new_feed.yml`;
const rawFeeds = "https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/";
const parser = new RSSParser();
const kinds = {
  blog: "Blogs",
  release: "Releases",
  changelog: "Changelogs",
  native: "Native RSS",
};
interface Entry {
  title: string;
  link: string;
  date?: string;
  month?: string;
  excerpt?: string;
}

interface Source {
  slug: string;
  title: string;
  label: string;
  description: string;
  url?: string;
  paused: boolean;
  kind: keyof typeof kinds;
  rss: string;
  mediaType?: FeedMediaType;
  xml?: string;
  upstream?: string;
  prereleases?: boolean;
  entries: Entry[];
  snapshot?: Snapshot | null;
}

function escapeMarkup(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

function httpUrl(value: string | undefined): string | undefined {
  const url = URL.parse(value ?? "");
  if (url?.protocol === "https:" || url?.protocol === "http:") return url.href;
}

function isoDate(value: string | undefined): string | undefined {
  const time = Date.parse(value ?? "");
  if (Number.isFinite(time)) return new Date(time).toISOString();
}

function renderDate(date: string | undefined, showYear = true): string {
  if (!date) return "";
  const label = new Intl.DateTimeFormat("en", {
    month: "short", day: "numeric", year: showYear ? "numeric" : undefined, timeZone: "UTC",
  }).format(new Date(date));
  return `<time datetime="${date}">${label}</time>`;
}

async function loadSource(config: FeedConfig): Promise<Source> {
  const { name: slug, feed } = config;
  const subscription = subscriptionFor(config, `feeds/${slug}.xml`);
  const source: Source = {
    slug,
    title: feed.title,
    label: feed.title,
    description: feed.description,
    url: subscription.sourceUrl,
    paused: subscription.paused,
    kind: "blog",
    rss: subscription.href,
    entries: [],
    snapshot: loadSnapshot(slug),
  };
  if (config.parserMode === "external") {
    for (const entry of source.snapshot?.preview ?? []) {
      const link = httpUrl(entry.link);
      if (link && entry.title) source.entries.push({ title: entry.title, link, date: isoDate(entry.date) });
    }
    return { ...source, kind: "native", mediaType: config.rssExtraction.mediaType };
  }
  if (config.parserMode === "rss") {
    source.upstream = config.rssExtraction.feedUrl;
  }
  if (config.parserMode === "github-releases") {
    const { owner, repo } = config.githubReleasesExtraction;
    source.kind = "release";
    source.prereleases = config.githubReleasesExtraction.includePrerelease ?? false;
    source.title = `${owner}/${repo}`;
    const label = topics.find(topic => Object.hasOwn(topic.feeds, slug))?.feeds[slug];
    source.label = label || feed.title.replace(/\s+releases$/i, "").replaceAll("-", " ") || repo;
  }
  if (config.parserMode === "changelog") source.kind = "changelog";

  const xmlPath = join(root, source.rss);
  if (existsSync(xmlPath)) {
    source.xml = readFileSync(xmlPath, "utf8");
    source.mediaType = "application/rss+xml";
    const parsed = await parser.parseString(source.xml);
    for (const item of parsed.items) {
      const link = httpUrl(item.link);
      const title = item.title?.trim();
      const excerpt = item.contentSnippet?.replace(/^what['’]s changed\r?\n/i, "").replace(/\s+/g, " ").trim();
      if (link && title) source.entries.push({ title, link, date: isoDate(item.isoDate ?? item.pubDate), month: source.snapshot?.months?.[link], excerpt });
    }
  }
  return source;
}

function rssLink(source: Source, prefix: string): string {
  return source.kind === "native" ? source.rss : prefix + source.rss;
}

function sourcePath(slug: string): string {
  return `sources/${slug}/`;
}

function hasFeed(source: Source): boolean {
  return !source.paused && (source.kind === "native" || Boolean(source.xml));
}

function rssActions(source: Source, prefix: string): string {
  if (!hasFeed(source)) return "";
  const href = escapeMarkup(rssLink(source, prefix));
  const title = escapeMarkup(source.title);
  const format = feedFormat(source);
  return `<span class="rss-actions">
    <a class="rss-link" href="${href}" aria-label="Open ${format} for ${title}">${format}</a>
    <button class="copy-button" type="button" data-copy="${href}" aria-label="Copy ${format} for ${title}" hidden>Copy</button>
  </span>`;
}

function page(
  title: string,
  description: string,
  prefix: string,
  main: string,
  { alternate = "", canonical, edition }: { alternate?: string; canonical?: URL; edition?: string } = {},
): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeMarkup(description)}">
  <meta name="theme-color" content="#f4ede2">
  <title>${escapeMarkup(title)}</title>
  ${canonical ? `<link rel="canonical" href="${escapeMarkup(canonical.href)}">
  <meta property="og:url" content="${escapeMarkup(canonical.href)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${escapeMarkup(title)}">
  <meta property="og:description" content="${escapeMarkup(description)}">` : ""}
  <link rel="icon" href="${prefix}favicon.ico" sizes="16x16 32x32 48x48 64x64">
  <link rel="stylesheet" href="${prefix}site.css">
  ${alternate}
  <script src="${prefix}site.js" defer></script>
  <script src="${prefix}analytics.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="shell masthead">
    <div class="nameplate">
      ${edition ? `<time class="masthead-edition" datetime="${edition}" title="Latest successful feed check"></time>` : ""}
      <a class="brand" href="${prefix || "./"}">AI RSS Feeds</a>
      <p>An open directory of feeds from across the web</p>
    </div>
  </header>
  ${main}
  <footer class="shell footer">
    <span>AI RSS Feeds</span>
    <nav aria-label="Footer">
      <a href="${requestUrl}" data-event="feed_request">Request a feed</a>
      <a href="${repository}">GitHub</a>
    </nav>
  </footer>
  <div class="toast" id="copy-status" role="status" aria-live="polite"></div>
</body>
</html>\n`;
}

function feedFormat(source: Source) {
  return source.mediaType === "application/atom+xml" ? "Atom" : "RSS";
}

function originLabel(source: Source) {
  if (source.kind === "native") return "Publisher’s " + feedFormat(source);
  if (source.kind === "release") return source.prereleases ? "GitHub · Includes prereleases" : "GitHub · Stable releases only";
  return source.upstream ? "RSS mirror" : "Generated from the website";
}

function row(source: Source, prefix = ""): string {
  const folder = prefix + sourcePath(source.slug);
  const count = source.entries.length;
  const { delayed, quiet } = health(source.snapshot, source.entries);
  const countLabel = { blog: "articles", release: "releases", changelog: "versions" };
  let meta = "Unavailable";
  if (source.paused) meta = "Subscriptions paused";
  else if (source.kind === "native") meta = "Publisher’s feed";
  else if (source.xml) meta = `${count} ${count === 1 ? countLabel[source.kind].slice(0, -1) : countLabel[source.kind]}`;

  if (prefix && hasFeed(source)) meta = originLabel(source);
  const warning = delayed ? "Update delayed" : quiet ? "No recent entries" : "";
  const sourceTopics = topics.filter((topic) => Object.hasOwn(topic.feeds, source.slug));
  const search = [source.title, source.slug, source.description, source.url, ...sourceTopics.map(({ title }) => title)]
    .join(" ").toLowerCase();
  const topicIds = sourceTopics.map(({ id }) => id).join(" ");
  return `<li class="feed-row" data-kind="${source.kind}" data-topics="${topicIds}" data-search="${escapeMarkup(search)}">
    <div class="feed-info">
      <a class="feed-title" href="${folder}">${escapeMarkup(source.title)}</a>
      <p>${kinds[source.kind]} <span aria-hidden="true">·</span> ${meta}${warning ? ` <span class="warning">· ${warning}</span>` : ""}</p>
    </div>
    ${rssActions(source, prefix)}
  </li>`;
}

function recentReleases(sources: Source[]): string {
  const latest = sources.filter((source) => source.kind === "release")
    .flatMap((source) => source.entries.filter((entry) => entry.date).map((entry) => ({ entry, source })))
    .sort((a, b) => (b.entry.date ?? "").localeCompare(a.entry.date ?? ""));
  const seenLinks = new Set<string>();
  const seenSources = new Set<string>();
  const selected: typeof latest = [];
  for (const release of latest) {
    const { entry, source } = release;
    if (seenLinks.has(entry.link) || seenSources.has(source.slug)) continue;
    seenLinks.add(entry.link);
    seenSources.add(source.slug);
    selected.push(release);
    if (selected.length === 3) break;
  }
  selected.sort((a, b) => (b.entry.date ?? "").slice(0, 10).localeCompare((a.entry.date ?? "").slice(0, 10))
    || a.source.label.localeCompare(b.source.label, "en"));
  return selected.map(({ entry, source }) => {
    const startsWithProject = entry.title.toLowerCase().startsWith(`${source.label.toLowerCase()} `);
    const title = startsWithProject ? entry.title.slice(source.label.length).trim() : entry.title;
    const project = startsWithProject || /^v?\d/.test(title)
      ? `<span class="activity-project">${escapeMarkup(source.label)}</span> `
      : "";
    const excerpt = entry.excerpt ?? "";
    const preview = excerpt.length > 116 ? `${excerpt.slice(0, 117).replace(/\s+\S*$/, "")}…` : excerpt;
    return `<li>
      ${renderDate(entry.date, false)}
      <h3><a href="${escapeMarkup(entry.link)}">${project}${escapeMarkup(title)}</a></h3>
      ${preview ? `<p>${escapeMarkup(preview)}</p>` : ""}
    </li>`;
  }).join("\n");
}

function topicSections(sources: Source[]): string {
  const available = new Set(sources.filter(hasFeed).map(({ slug }) => slug));
  return topics.slice(0, 3).map(({ id, title, feeds }) => {
    const links = Object.entries(feeds)
      .filter(([slug]) => available.has(slug))
      .slice(0, 2)
      .map(([slug, label]) => `<li><a href="${sourcePath(slug)}">${escapeMarkup(label)}</a></li>`)
      .join("\n");
    if (!links) return "";
    const label = escapeMarkup(title);
    return `<section class="topic" data-topic="${id}" aria-labelledby="topic-${id}">
      <h3 id="topic-${id}"><a href="${topicPath(id)}">${label}</a></h3>
      <ul>${links}</ul>
    </section>`;
  }).join("\n");
}

function home(sources: Source[], canonical?: URL): string {
  const counts = Object.entries(kinds).map(([kind, label]) => ({
    kind,
    label,
    count: sources.filter((source) => source.kind === kind).length,
  }));
  const filters = [{ kind: "all", label: "All feeds", count: sources.length }, ...counts]
    .filter(({ count }) => count)
    .map(({ kind, label, count }) => `<button class="filter" type="button" data-filter="${kind}" aria-pressed="${kind === "all"}">${label} <span aria-hidden="true">${count}</span></button>`)
    .join("\n");
  const releases = recentReleases(sources);
  const sections = topicSections(sources);
  const count = sources.filter(hasFeed).length;
  const edition = sources.reduce<string | undefined>((latest, source) => {
    const checked = source.xml ? isoDate(source.snapshot?.lastSuccess) : undefined;
    return checked && (!latest || checked > latest) ? checked : latest;
  }, undefined);

  return page("AI RSS Feeds — Open RSS Directory", "Browse and subscribe to RSS feeds for news, independent writing, video channels, software releases, and more.", "", `
  <main class="shell" id="main">
    <div class="front-page">
      <section class="hero" aria-labelledby="hero-title">
        <img class="hero-art" src="assets/editorial-pages.webp" alt="" width="1440" height="623" fetchpriority="high">
        <h1 id="hero-title">Find voices worth following.</h1>
        <p>Follow AI labs, developer blogs and GitHub releases in your RSS reader.</p>
        <a class="button button-accent" href="./#directory">Explore all ${count} feeds</a>
      </section>
      ${sections.trim() ? `<section class="topics" aria-labelledby="topics-title">
        <h2 id="topics-title">Browse by topic</h2>
        ${sections}
      </section>` : ""}
      ${releases ? `<aside class="activity" aria-labelledby="activity-title">
        <h2 id="activity-title">Recent updates</h2>
        <ul>${releases}</ul>
      </aside>` : ""}
    </div>
    <section class="directory" id="directory" aria-labelledby="directory-title">
      <div class="directory-tools">
        <form id="feed-search" class="search-box" role="search" hidden>
          <label for="search" class="visually-hidden">Search feeds</label>
          <input id="search" type="search" placeholder="Search feeds" autocomplete="off" aria-controls="feed-list">
        </form>
        <a class="button button-outline" href="feeds.opml" download>Download OPML</a>
      </div>
      <div class="section-heading">
        <h2 id="directory-title" tabindex="-1">Feed directory</h2>
        <div class="results-meta">
          <a id="clear-topic" href="./#directory" hidden>All topics</a>
          <p id="results" role="status">${sources.length} feeds</p>
        </div>
      </div>
      <nav class="topic-links" aria-label="Topic collections">${topicLinks(sources)}</nav>
      <div class="directory-controls" hidden>
        <div class="filter-list" role="group" aria-label="Filter by source type">${filters}</div>
      </div>
      <ul class="feed-list" id="feed-list">${sources.map(source => row(source)).join("\n")}</ul>
      <div class="empty-state" id="no-results" hidden>
        <p>No feeds match your search.</p>
        <button class="copy-button" id="reset" type="button">Clear filters</button>
      </div>
    </section>
  </main>`, { canonical, edition });
}

type Topic = typeof topics[number];

function group(topic: Topic, sources: Source[]) {
  return sources.filter(source => hasFeed(source) && Object.hasOwn(topic.feeds, source.slug));
}

function topicLinks(sources: Source[], prefix = "", current?: Topic) {
  return topics.filter(topic => topic !== current && group(topic, sources).length)
    .map(topic => `<a href="${prefix}${topicPath(topic.id)}">${escapeMarkup(topic.title)}</a>`).join("");
}

function entryDate(entry: Entry) {
  if (entry.date) return renderDate(entry.date);
  if (!entry.month || !/^\d{4}-(0[1-9]|1[012])$/.test(entry.month)) return "";
  const label = new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" })
    .format(new Date(entry.month + "-01"));
  return `<time datetime="${entry.month}">${label}</time>`;
}

function entryRow(entry: Entry, source?: Source) {
  const label = source ? `<span class="entry-byline">${escapeMarkup(source.label)}</span> ` : "";
  return `<li><a href="${escapeMarkup(entry.link)}">${label}${escapeMarkup(entry.title)}</a>${entryDate(entry)}</li>`;
}

function topicPage(topic: Topic, sources: Source[], canonical?: URL): string {
  const prefix = "../../";
  const members = group(topic, sources);
  const latest = members.flatMap(source => source.entries.filter(entry => entry.date)
    .map(entry => ({ entry, source })))
    .sort((a, b) => b.entry.date!.localeCompare(a.entry.date!));
  const seen = new Set<string>();
  const stories = latest.filter(({ source }) => {
    if (seen.has(source.slug)) return false;
    seen.add(source.slug);
    return true;
  }).slice(0, 5);
  const name = topic.id === "open-source" ? "Open source GitHub releases" : topic.title;
  return page(`${name} RSS feeds and OPML — AI RSS Feeds`, topic.intro, prefix, `
  <main class="shell source-page" id="main" data-collection="${topic.id}">
    <a class="back-link" href="${prefix}#directory">Feed directory</a>
    <header class="source-header">
      <h1>${escapeMarkup(name)} RSS feeds</h1>
      <p class="source-description">${escapeMarkup(topic.intro)}</p>
      <div class="source-links">
        <a class="button button-accent" href="feeds.opml" download="${topic.id}.opml">Download OPML</a>
        <span>Import ${members.length} ${members.length === 1 ? "feed" : "feeds"} into your reader</span>
      </div>
    </header>
    <section class="entries">
      <h2>Choose a feed</h2>
      <ul class="feed-list">${members.map(source => row(source, prefix)).join("\n")}</ul>
    </section>
    ${stories.length ? `<section class="entries">
      <h2>Latest from the publishers</h2>
      <ul>${stories.map(({ entry, source }) => entryRow(entry, source)).join("\n")}</ul>
    </section>` : ""}
    <nav class="topic-links" aria-label="More topics">${topicLinks(sources, prefix, topic)}</nav>
  </main>`, { canonical });
}

function sourcePage(source: Source, catalog: Source[], base?: URL): string {
  const prefix = "../../";
  const href = escapeMarkup(rssLink(source, prefix));
  const address = escapeMarkup(new URL(source.rss, base ?? rawFeeds).href);
  const available = hasFeed(source);
  const format = feedFormat(source);
  const subject = source.kind === "release" ? `${source.label} Releases` : source.title;
  const title = available ? `${subject} ${format} Feed — AI RSS Feeds` : `${subject} — AI RSS Feeds`;
  const summary = available ? `Subscribe to ${subject} via ${format}. ${source.description}`.trim() : source.description;
  const canonicalSlug = catalogSlug(source.slug);
  const canonical = base ? new URL(sourcePath(canonicalSlug), base) : undefined;
  const relatedTopics = topics.filter(topic => Object.hasOwn(topic.feeds, canonicalSlug));
  const related = catalog.filter(other => hasFeed(other) && other.slug !== canonicalSlug &&
    relatedTopics.some(topic => Object.hasOwn(topic.feeds, other.slug))).slice(0, 4);
  const { latest, quiet, delayed, total, passed, since, median } = health(source.snapshot, source.entries);
  const checked = isoDate(source.snapshot?.lastSuccess);
  const checkTime = checked ? `<time datetime="${checked}">${checked.slice(0, 10)} at ${checked.slice(11, 16)} UTC</time>` : "";
  const alternate = available && source.mediaType
    ? `<link rel="alternate" type="${source.mediaType}" title="${escapeMarkup(source.title)}" href="${href}">`
    : "";
  const origin = source.kind === "native" ? `The publisher delivers this ${format} feed directly to your reader.`
    : source.kind === "release" ? `AI RSS Feeds uses the GitHub Releases API. ${source.prereleases ? "It includes prereleases." : "It lists stable releases only."} Drafts are excluded.`
    : source.upstream ? `AI RSS Feeds mirrors the <a href="${escapeMarkup(source.upstream)}">publisher’s feed</a> at this address.`
    : "AI RSS Feeds generates this feed from the publisher’s website.";
  const breadcrumbs = relatedTopics.map(topic =>
    `<a href="${prefix}${topicPath(topic.id)}">${escapeMarkup(topic.title)}</a>`).join("");
  const days = median && median >= 86_400_000 ? Math.round(median / 86_400_000) : 0;
  const interval = !days ? "Less than a day" : days === 1 ? "About a day" : `About ${days} days`;
  return page(title, summary, prefix, `
  <main class="shell source-page" id="main">
    <nav class="topic-links breadcrumbs" aria-label="Browse feeds">
      <a href="${prefix}#directory">Feed directory</a>${breadcrumbs}
    </nav>
    <section class="source-header" aria-labelledby="source-title">
      <h1 id="source-title">${escapeMarkup(subject)}</h1>
      ${source.description ? `<p class="source-description">${escapeMarkup(source.description)}</p>` : ""}
      ${available ? `<p class="provenance">${origin}</p>
        <div class="subscription">
          <a class="address" data-event="feed_open" href="${href}">${address}</a>
          ${rssActions(source, prefix)}
        </div>` : ""}
      ${source.paused ? '<p class="warning">Subscriptions paused while this feed’s identity is checked.</p>' : ""}
      ${delayed ? '<p class="warning">Latest check failed. Any entries below are from the last successful check.</p>' : ""}
      ${quiet ? '<p class="warning">No recent dated entries. Check the publisher for newer posts.</p>' : ""}
      ${source.url ? `<a class="publisher" href="${escapeMarkup(source.url)}">Visit source</a>` : ""}
    </section>
    ${source.paused ? "" : `<dl class="feed-facts">
      <div><dt>Latest dated entry</dt><dd>${latest ? renderDate(latest) : "No exact date available"}</dd></div>
      ${median ? `<div><dt>Typical gap between entries</dt><dd>${interval} (median)</dd></div>` : ""}
      <div><dt>Last successful check</dt><dd>${checkTime || "Pending"}</dd></div>
      ${total ? `<div><dt>Checks since ${renderDate(isoDate(since))}</dt><dd>${passed} of ${total} passed</dd></div>` : ""}
    </dl>
    <p class="check-note">Checks are scheduled hourly and can run late. A passing check confirms the feed could be read.</p>
    <section class="entries" aria-labelledby="entries-title">
      <h2 id="entries-title">Recent entries</h2>
      ${source.entries.length ? `<ul>${source.entries.map(entry => entryRow(entry)).join("\n")}</ul>`
        : `<p>${source.kind === "native" ? "Open the publisher’s feed for the latest entries." : "There are no entries available in this feed yet."}</p>`}
    </section>`}
    ${related.length ? `<section class="entries"><h2>Related feeds</h2>
      <ul>${related.map(other => `<li><a href="${prefix}${sourcePath(other.slug)}">${escapeMarkup(other.title)}</a>${originLabel(other)}</li>`).join("")}</ul></section>` : ""}
  </main>`, { alternate, canonical });
}

function opml(sources: Source[], base: string, title = "AI RSS Feeds"): string {
  const outlines = sources.filter(hasFeed).map((source) => {
    const title = escapeMarkup(source.title);
    const url = new URL(source.rss, base).href;
    return `    <outline text="${title}" title="${title}" type="rss" xmlUrl="${escapeMarkup(url)}"${source.url ? ` htmlUrl="${escapeMarkup(source.url)}"` : ""}/>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head><title>${escapeMarkup(title)}</title></head>
  <body>
${outlines.join("\n")}
  </body>
</opml>\n`;
}

function sitemap(sources: Source[], base: URL): string {
  const paths = [
    "",
    ...topics.filter(topic => group(topic, sources).length).map(topic => topicPath(topic.id)),
    ...sources.filter(hasFeed).map(({ slug }) => sourcePath(slug)),
  ];
  const urls = paths.map((path) => `  <url><loc>${escapeMarkup(new URL(path, base).href)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.join("\n")}
</urlset>\n`;
}

function write(relative: string, content: string): void {
  const path = join(output, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

async function build(): Promise<void> {
  const siteUrl = process.env.SITE_URL?.trim();
  const base = URL.parse(siteUrl ?? "") ?? undefined;
  if (siteUrl && (!base || !httpUrl(siteUrl) || base.search || base.hash || base.username || base.password)) {
    throw new Error("SITE_URL must be an HTTP(S) site root, with an optional path");
  }
  if (base && !base.pathname.endsWith("/")) base.pathname += "/";

  const configsDir = join(root, "configs");
  const files = readdirSync(configsDir).filter((file) => file.endsWith(".json"));
  if (!files.length) throw new Error("No feed configs found");
  const sources = await Promise.all(files.map((file) => loadSource(readFeedConfig(join(configsDir, file)))));
  sources.sort((a, b) => a.title.localeCompare(b.title, "en"));
  const catalog = sources.filter(({ slug }) => catalogSlug(slug) === slug);
  const catalogSlugs = new Set(catalog.map(({ slug }) => slug));
  for (const { slug } of sources) {
    const primary = catalogSlug(slug);
    if (!catalogSlugs.has(primary)) throw new Error(`Missing catalog source ${primary} for ${slug}`);
  }

  rmSync(output, { force: true, recursive: true });
  write("index.html", home(catalog, base));
  write("feeds.opml", opml(catalog, base?.href ?? rawFeeds));
  const batch = join(root, "cache", "_batch.json");
  write("health.json", existsSync(batch) ? readFileSync(batch, "utf8") : JSON.stringify({ lastBatch: null }));
  for (const topic of topics) {
    const members = group(topic, catalog);
    if (!members.length) continue;
    const path = topicPath(topic.id);
    write(`${path}index.html`, topicPage(topic, catalog, base ? new URL(path, base) : undefined));
    write(`${path}feeds.opml`, opml(members, base?.href ?? rawFeeds, topic.title));
  }
  if (catalogSlugs.has("monzo-blog")) {
    write("_redirects", "/sources/share-google/ /sources/monzo-blog/ 301\n");
    write("sources/share-google/index.html", '<meta http-equiv="refresh" content="0;url=../monzo-blog/"><a href="../monzo-blog/">Monzo Blog</a>');
  }
  if (base) {
    write("sitemap.xml", sitemap(catalog, base));
    write("robots.txt", `User-agent: *\nDisallow:\n\nSitemap: ${new URL("sitemap.xml", base).href}\n`);
  }
  for (const source of sources) {
    const path = sourcePath(source.slug);
    write(`${path}index.html`, sourcePage(source, catalog, base));
    if (source.xml) {
      const xml = base ? source.xml.replace(`href="${rawFeeds}${source.rss}" rel="self"`,
        () => `href="${escapeMarkup(new URL(source.rss, base).href)}" rel="self"`) : source.xml;
      write(source.rss, xml);
    }
  }
  for (const file of ["favicon.ico", "site.css", "site.js", "analytics.js"]) copyFileSync(join(assets, file), join(output, file));
  cpSync(join(assets, "assets"), join(output, "assets"), { recursive: true });
  const hosted = sources.filter((source) => source.xml).length;
  const subscriptions = catalog.filter(hasFeed).length;
  console.log(`Built ${sources.length} source pages, ${hosted} RSS files, and ${subscriptions} OPML subscriptions in dist/site`);
}

if (import.meta.main) await build();
