import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import RSSParser from "rss-parser";
import { makeOpml } from "../site/export.js";
import { catalogSlug } from "./feed-catalog.js";
import { readFeedConfig } from "./feed-config.js";
import { loadSnapshot } from "./snapshot.js";
import { topics, topicPath } from "./topics.js";
import { subscriptionFor } from "./subscription.js";
import { directoryMetadata, relatedFeeds } from "./directory-metadata.js";
import {
  directory, esc, exportItem, feedFormat, group, hasFeed, mark, memberships, originLabel, period, renderDate,
  repository, requestUrl, rssActions, rssLink, searchBox, sourcePath, timing,
  type Entry, type Source, type Topic,
} from "./directory.js";
import { icon, topicIcon } from "./icons.js";
import { guide } from "./guide.js";
import type { FeedConfig } from "./types.js";

const root = join(import.meta.dir, "..");
const assets = join(root, "site");
const output = join(root, "dist", "site");
const rawFeeds = "https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/";
const parser = new RSSParser();
const marksDir = join(assets, "assets", "marks");
const marks = new Map((existsSync(marksDir) ? readdirSync(marksDir) : [])
  .filter(name => /^[a-z0-9-]+\.(?:svg|png|ico|webp|jpg)$/.test(name))
  .map(name => [name.split(".")[0], name]));

function httpUrl(value: string | undefined): string | undefined {
  const url = URL.parse(value ?? "");
  if (url?.protocol === "https:" || url?.protocol === "http:") return url.href;
}

function isoDate(value: string | undefined): string | undefined {
  const time = Date.parse(value ?? "");
  if (Number.isFinite(time)) return new Date(time).toISOString();
}

function releaseExcerpt(text: string | undefined, title: string) {
  const line = (text ?? "").split(/\r?\n/).map(s => s.trim()).find(s =>
    s.length > 20 && s !== title && !/^(?:https?:\/\/|full changelog|new contributors|what['’]s changed)/i.test(s));
  if (!line) return;
  const clean = line.replace(/\s+by @\S+ in https:\/\/github\.com\/.*$/i, "").replace(/\s+/g, " ");
  return clean.length <= 170 ? clean : clean.slice(0, 170).replace(/\s+\S*$/, "") + "…";
}

async function loadSource(config: FeedConfig, base?: URL): Promise<Source> {
  const { name: slug, feed } = config;
  const subscription = subscriptionFor(config, `feeds/${slug}.xml`);
  const source: Source = {
    ...directoryMetadata(config),
    mark: marks.get(catalogSlug(slug)),
    slug, title: feed.title, label: feed.title, description: feed.description,
    url: subscription.sourceUrl, paused: subscription.paused, rss: subscription.href,
    address: new URL(subscription.href, base ?? rawFeeds).href,
    entries: [], snapshot: loadSnapshot(slug),
  };
  if (config.parserMode === "external") {
    for (const entry of source.snapshot?.preview ?? []) {
      const link = httpUrl(entry.link);
      if (link && entry.title) source.entries.push({ title: entry.title, link, date: isoDate(entry.date) });
    }
    return { ...source, mediaType: config.rssExtraction.mediaType };
  }
  if (config.parserMode === "rss") source.upstream = config.rssExtraction.feedUrl;
  if (config.parserMode === "github-releases") {
    const { owner, repo, includePrerelease } = config.githubReleasesExtraction;
    source.prereleases = includePrerelease ?? false;
    source.title = `${owner}/${repo}`;
    source.label = memberships(slug)[0]?.feeds[slug] || feed.title.replace(/\s+releases$/i, "").replaceAll("-", " ") || repo;
  }

  const xmlPath = join(root, source.rss);
  if (existsSync(xmlPath)) {
    source.xml = readFileSync(xmlPath, "utf8");
    source.mediaType = "application/rss+xml";
    const parsed = await parser.parseString(source.xml);
    for (const item of parsed.items) {
      const link = httpUrl(item.link);
      const title = item.title?.trim();
      if (!link || !title) continue;
      const excerpt = source.type === "Release" ? releaseExcerpt(item.contentSnippet, title) : undefined;
      source.entries.push({ title, link, date: isoDate(item.isoDate ?? item.pubDate), month: source.snapshot?.months?.[link], excerpt });
    }
  }
  return source;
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
  <meta name="description" content="${esc(description)}">
  <meta name="theme-color" content="#fcfbf8">
  <title>${esc(title)}</title>
  ${canonical ? `<link rel="canonical" href="${esc(canonical.href)}">
  <meta property="og:url" content="${esc(canonical.href)}">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">` : ""}
  <link rel="icon" href="${prefix}favicon.ico" sizes="16x16 32x32 48x48 64x64">
  <link rel="preload" as="font" href="${prefix}assets/inter-latin.woff2" type="font/woff2" crossorigin>
  <link rel="preload" as="font" href="${prefix}assets/newsreader-latin.woff2" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${prefix}site.css">
  ${alternate}
  <script src="${prefix}site.js" type="module"></script>
  <script src="${prefix}analytics.js" defer></script>
</head>
<body>
  <a class="skip-link" href="#main">Skip to content</a>
  ${!prefix ? '<a class="skip-link" href="#search">Skip to search</a>' : ""}
  <header class="masthead">
    <div class="shell masthead-inner">
      <a class="brand" href="${prefix || "./"}"><span>${icon("rss")}</span>AI RSS Feeds</a>
      <button id="nav-toggle" class="icon-link" aria-controls="main-nav" aria-expanded="false" aria-label="Menu" hidden>${icon("menu")}${icon("close")}</button>
      <nav class="main-nav" id="main-nav" aria-label="Main">
        <a href="${prefix}#directory"${!prefix ? ' aria-current="page"' : ""}>Directory</a>
        <details data-popover class="nav-topics">
          <summary>Topics ${icon("down")}</summary>
          <div class="popover">
            ${topics.map(topic => `<a href="${prefix}${topicPath(topic.id)}">${topicIcon(topic.id)}${esc(topic.title)}</a>`).join("")}
          </div>
        </details>
        <a href="${prefix}#updates">Latest</a>
        <a href="${prefix}how-to-subscribe/">How to subscribe</a>
        <a class="button button-outline request" href="${requestUrl}" data-event="feed_request">${icon("plus")} Request a feed</a>
      </nav>
    </div>
  </header>
  ${main}
  <footer class="shell footer">
    <span>AI RSS Feeds${edition ? ` · Last checked ${renderDate(edition)}` : ""}</span>
    <nav aria-label="Footer">
      <a href="${prefix}how-to-subscribe/">Subscription guide</a>
      <a href="${requestUrl}" data-event="feed_request">Request a feed</a>
      <a href="${repository}">GitHub ${icon("external")}</a>
    </nav>
  </footer>
  <div class="toast" id="error-status" role="alert"></div>
  <div class="visually-hidden" id="copy-status" role="status" aria-live="polite"></div>
</body>
</html>\n`;
}

interface Story { entry: Entry; source: Source }

function latestStories(sources: Source[], diverse = false) {
  const candidates: Story[] = [];
  for (const source of sources.filter(hasFeed)) {
    const entry = source.entries.filter(item => item.date).sort((a, b) => b.date!.localeCompare(a.date!))[0];
    if (entry) candidates.push({ source, entry });
  }
  candidates.sort((a, b) => b.entry.date!.localeCompare(a.entry.date!));
  if (!diverse) return candidates.slice(0, 5);
  // The front page covers the three main editorial beats and the topic pages go deeper.
  const picks = ["Release", "News", "Blog"].map(type =>
    candidates.find(({ source }) => source.type === type && source.language === "English" &&
      memberships(source.slug).some(topic => topic.id !== "finance")));
  const result = picks.filter((story): story is Story => Boolean(story));
  for (const item of candidates) {
    if (result.length >= 3) break;
    if (!result.includes(item)) result.push(item);
  }
  return result.sort((a, b) => b.entry.date!.localeCompare(a.entry.date!));
}

function stories(items: Story[], prefix: string) {
  return items.map(({ entry, source }) => {
    const byline = memberships(source.slug)[0]?.feeds[source.slug] ?? source.label;
    const headline = source.type !== "Release" ? entry.title
      : entry.title.toLowerCase().startsWith(source.label.toLowerCase() + " ")
        ? source.label + entry.title.slice(source.label.length)
        : source.label + " " + entry.title;
    return `<li>
      <a class="story-title" href="${esc(entry.link)}">${esc(headline)}</a>
      <p><a href="${prefix}${sourcePath(source.slug)}">${esc(byline)}</a> · ${renderDate(entry.date, false)}</p>
    </li>`;
  }).join("\n");
}

function topicLinks(sources: Source[], prefix = "", current?: Topic) {
  return topics.filter(topic => topic !== current && group(topic, sources).length)
    .map(topic => `<a href="${prefix}${topicPath(topic.id)}">${topicIcon(topic.id)}${esc(topic.title)}</a>`).join("");
}

function home(sources: Source[], canonical?: URL): string {
  const edition = sources.filter(hasFeed).map(s => isoDate(s.snapshot?.lastSuccess)).filter(Boolean).sort().at(-1);
  const featured = ["openai-com", "anthropic", "claude-code-releases", "deepmind-blog", "huggingface-co", "cursor-blog"];
  const rank = (s: Source) => hasFeed(s) && featured.includes(s.slug) ? featured.indexOf(s.slug) : featured.length;
  const ordered = [...sources].sort((a, b) => rank(a) - rank(b));
  const updates = latestStories(sources, true);
  return page("AI RSS Feeds — RSS directory for AI labs, blogs and GitHub releases",
    "Find a publisher’s RSS or Atom address, subscribe to websites without built-in RSS, and export a custom list of AI and developer feeds as OPML.", "", `
  <main class="shell home" id="main">
    <section class="lead" aria-labelledby="hero-title">
      <h1 id="hero-title">Find your next feed<span>.</span></h1>
      <p>Follow AI labs, developer blogs and GitHub releases in your RSS reader.</p>
      ${searchBox()}
      <nav id="topics" class="topic-links" aria-label="Browse by topic">${topicLinks(sources)}</nav>
    </section>
    ${directory(ordered, sources)}
    <p class="request-note">Missing a source? <a href="${requestUrl}" data-event="feed_request">Request a feed on GitHub ${icon("external")}</a></p>
    <section class="entries activity" id="updates">
      <div class="section-heading"><h2>Latest updates</h2><a href="#directory">Back to directory</a></div>
      <ul>${stories(updates, "")}</ul>
    </section>
  </main>`, { canonical, edition });
}

function entryRow(entry: Entry) {
  return `<li>
    <div><a href="${esc(entry.link)}">${esc(entry.title)}</a>${entry.excerpt ? `<p>${esc(entry.excerpt)}</p>` : ""}</div>
    ${renderDate(entry.date) || period(entry.month)}
  </li>`;
}

function topicPage(topic: Topic, sources: Source[], canonical?: URL): string {
  const prefix = "../../";
  const members = group(topic, sources);
  const updates = latestStories(members);
  const name = topic.id === "open-source" ? "Open source GitHub releases" : topic.title;
  const delayed = members.filter(source => timing(source).delayed).map(source => esc(topic.feeds[source.slug] || source.label));
  return page(`${name} RSS feeds and OPML — AI RSS Feeds`, topic.intro, prefix, `
  <main class="shell collection" id="main" data-collection="${topic.id}">
    <a class="back-link" href="${prefix}#directory">${icon("back")} All feeds</a>
    <header class="source-header">
      <h1>${esc(name)} RSS feeds</h1>
      <p class="source-description">${esc(topic.intro)}</p>
      ${delayed.length ? `<p class="warning">Update delayed for ${delayed.join(", ")}. Previous entries are still available.</p>` : ""}
      ${searchBox()}
    </header>
    ${directory(members, sources, topic)}
    ${updates.length ? `<section class="entries topic-updates"><h2>Latest from the publishers</h2><ul>${stories(updates, prefix)}</ul></section>` : ""}
    <nav class="topic-links" aria-label="More topics">${topicLinks(sources, prefix, topic)}</nav>
  </main>`, { canonical });
}

function sourcePage(source: Source, related: Source[], base?: URL): string {
  const prefix = "../../";
  const href = esc(rssLink(source, prefix));
  const available = hasFeed(source);
  const format = feedFormat(source);
  const subject = source.provider === "GitHub" ? `${source.label} Releases` : source.title;
  const title = available ? `${subject} ${format} Feed — AI RSS Feeds` : `${subject} — AI RSS Feeds`;
  const summary = available ? `Subscribe to ${subject} via ${format}. ${source.description}`.trim() : source.description;
  const canonicalSlug = catalogSlug(source.slug);
  const canonical = base ? new URL(sourcePath(canonicalSlug), base) : undefined;
  const { latestLabel, quiet, delayed, total, passed, since, cadence } = timing(source);
  const checked = isoDate(source.snapshot?.lastSuccess);
  const checkTime = checked ? `<time datetime="${checked}">${checked.slice(0, 10)} at ${checked.slice(11, 16)} UTC</time>` : "";
  const alternate = available && source.mediaType
    ? `<link rel="alternate" type="${source.mediaType}" title="${esc(source.title)}" href="${href}">` : "";
  const origin = source.provider === "Publisher" ? `The publisher delivers this ${format} feed directly to your reader.`
    : source.provider === "GitHub" ? `AI RSS Feeds uses the GitHub Releases API and ${source.prereleases ? "includes prereleases." : "lists stable releases only."}`
    : source.upstream ? `AI RSS Feeds mirrors the <a href="${esc(source.upstream)}">publisher’s feed</a> at this address.`
    : "AI RSS Feeds generates this feed from the publisher’s website.";
  const note = source.slug === "monzo-blog" ? "Monzo’s old feed stopped updating in 2019. Replace that subscription with the address below to follow the UK blog."
    : source.slug === "windsurf" ? "Existing subscribers can keep the Windsurf feed address."
    : source.slug === "deepmind-blog" ? "The blog lists months without exact publication dates."
    : source.slug === "cursor-blog" ? "This feed covers blog posts. The product changelog and third-party coverage are separate."
    : "";
  const breadcrumbs = memberships(canonicalSlug).map(topic =>
    `<a href="${prefix}${topicPath(topic.id)}">${esc(topic.title)}</a>`).join("");
  const preview = source.entries.slice(0, 5);
  const more = source.entries.slice(5);
  return page(title, summary, prefix, `
  <main class="shell source-page" id="main">
    <nav class="breadcrumbs" aria-label="Browse feeds">
      <a href="${prefix}#directory">${icon("back")} All feeds</a>${breadcrumbs}
    </nav>
    <section class="source-header" aria-labelledby="source-title">
      <div class="source-heading">${mark(source, prefix)}<h1 id="source-title">${esc(subject)}</h1></div>
      ${source.description ? `<p class="source-description">${esc(source.description)}</p>` : ""}
      ${source.paused ? '<p class="warning">Subscriptions paused while this feed’s identity is checked.</p>' : ""}
      ${delayed ? '<p class="warning">Latest check failed. Any entries below are from the last successful check.</p>' : ""}
      ${quiet ? '<p class="warning">No recent dated entries. Check the publisher for newer posts.</p>' : ""}
      ${available ? `<div class="subscription">
        <a class="address" data-event="feed_open" href="${href}">${esc(source.address)}</a>
        ${rssActions(source, prefix)}
      </div>` : ""}
      ${available ? `<p class="provenance">${origin} ${note}</p>` : ""}
      <div class="source-links">
        ${source.url ? `<a class="publisher" href="${esc(source.url)}">Visit source ${icon("external")}</a>` : ""}
        ${available ? `<a href="${prefix}how-to-subscribe/">How to subscribe</a>` : ""}
      </div>
    </section>
    ${source.paused ? "" : `<dl class="feed-facts">
      <div><dt>Latest entry</dt><dd>${latestLabel || "Date unavailable"}</dd></div>
      <div><dt>Language</dt><dd>${esc(source.language)}</dd></div>
      <div><dt>Last successful check</dt><dd>${checkTime || "Pending"}</dd></div>
    </dl>
    <details class="check-note">
      <summary>Feed history and checks</summary>
      ${cadence ? `<p>${cadence} between dated entries (median).</p>` : ""}
      ${total ? `<p>${passed} of ${total} checks passed since ${renderDate(isoDate(since))}.</p>` : ""}
      <p>Checks are scheduled hourly and can run late. A passing check confirms the feed could be read. Publishers set their own posting schedules.</p>
    </details>
    <div class="reading-grid">
      <section class="entries" aria-labelledby="entries-title">
        <h2 id="entries-title">Recent entries</h2>
        ${preview.length ? `<ul>${preview.map(entryRow).join("\n")}</ul>`
          : `<p>${source.provider === "Publisher" ? "Open the publisher’s feed for the latest entries." : "There are no entries available in this feed yet."}</p>`}
        ${more.length ? `<details class="more-entries">
          <summary><span>Show all ${source.entries.length} entries</span><span>Show fewer entries</span></summary>
          <ul>${more.map(entryRow).join("\n")}</ul>
        </details>` : ""}
      </section>
      <aside class="related">
        <h2>${related.length ? "Related feeds" : "Explore more"}</h2>
        ${related.length ? `<ul>${related.map(other => `<li><a href="${prefix}${sourcePath(other.slug)}">${mark(other, prefix)}<span>${esc(other.label)}<small>${originLabel(other)}</small></span></a></li>`).join("")}</ul>`
         : `<a href="${prefix}#topics">Browse topic collections ${icon("arrow")}</a>`}
      </aside>
    </div>`}
  </main>`, { alternate, canonical });
}

function sitemap(sources: Source[], base: URL): string {
  const paths = [
    "", "how-to-subscribe/",
    ...topics.filter(topic => group(topic, sources).length).map(topic => topicPath(topic.id)),
    ...sources.filter(hasFeed).map(({ slug }) => sourcePath(slug)),
  ];
  const urls = paths.map(path => `  <url><loc>${esc(new URL(path, base).href)}</loc></url>`);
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
  const sources = await Promise.all(files.map((file) => loadSource(readFeedConfig(join(configsDir, file)), base)));
  sources.sort((a, b) => a.title.localeCompare(b.title, "en"));
  const catalog = sources.filter(({ slug }) => catalogSlug(slug) === slug);
  const catalogSlugs = new Set(catalog.map(({ slug }) => slug));
  for (const { slug } of sources) {
    const primary = catalogSlug(slug);
    if (!catalogSlugs.has(primary)) throw new Error(`Missing catalog source ${primary} for ${slug}`);
  }

  rmSync(output, { force: true, recursive: true });
  write("index.html", home(catalog, base));
  const available = catalog.filter(hasFeed);
  const graph = relatedFeeds(available);
  write("feeds.opml", makeOpml(available.map(exportItem)));
  write("how-to-subscribe/index.html", page("How to subscribe to RSS feeds and import OPML — AI RSS Feeds",
    "Follow a website with Feedly or Inoreader. Copy a feed address, import a topic or export your own OPML list.",
    "../", guide(), { canonical: base ? new URL("how-to-subscribe/", base) : undefined }));
  const batch = join(root, "cache", "_batch.json");
  write("health.json", existsSync(batch) ? readFileSync(batch, "utf8") : JSON.stringify({ lastBatch: null }));
  for (const topic of topics) {
    const members = group(topic, catalog);
    if (!members.length) continue;
    const path = topicPath(topic.id);
    write(`${path}index.html`, topicPage(topic, catalog, base ? new URL(path, base) : undefined));
    write(`${path}feeds.opml`, makeOpml(members.map(exportItem), topic.title));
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
    write(`${path}index.html`, sourcePage(source, graph.get(catalogSlug(source.slug)) ?? [], base));
    if (source.xml) {
      const xml = base ? source.xml.replace(`href="${rawFeeds}${source.rss}" rel="self"`,
        () => `href="${esc(new URL(source.rss, base).href)}" rel="self"`) : source.xml;
      write(source.rss, xml);
    }
  }
  for (const file of ["favicon.ico", "site.css", "site.js", "analytics.js", "export.js", "search.js"]) copyFileSync(join(assets, file), join(output, file));
  cpSync(join(assets, "assets"), join(output, "assets"), {
    recursive: true,
    filter: path => !path.endsWith("newsprint.webp") && !path.endsWith("editorial-pages.webp"),
  });
  const hosted = sources.filter((source) => source.xml).length;
  const subscriptions = catalog.filter(hasFeed).length;
  console.log(`Built ${sources.length} source pages, ${hosted} RSS files, and ${subscriptions} OPML subscriptions in dist/site`);
}

if (import.meta.main) await build();
