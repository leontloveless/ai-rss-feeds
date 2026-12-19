#!/usr/bin/env bun
/**
 * Deterministic feed adder: detects URL type and uses the right parser mode.
 *
 * Supports:
 *   - GitHub repo URLs → github-releases mode
 *   - GitHub CHANGELOG.md URLs → github-releases mode (uses releases API)
 *   - Blog URLs with native RSS/Atom → external mode
 *   - Other pages → explicit Agentic Workflow fallback marker
 *
 * Usage:
 *   bun run src/add-smart.ts https://github.com/owner/repo
 *   bun run src/add-smart.ts https://github.com/owner/repo/blob/main/CHANGELOG.md
 *   bun run src/add-smart.ts https://example.com/blog
 */

import * as cheerio from "cheerio";
import { writeFileSync, mkdirSync, readdirSync, existsSync } from "fs";
import { join } from "path";
import { fetchGitHubAPI, fetchSource, SourceCertificateError } from "./fetcher.js";
import { publicationPattern } from "./feed-health.js";
import { parsePublishedFeed } from "./feed-verification.js";
import { prepareFeed } from "./prepare-feed.js";
import { savePreparedFeed } from "./snapshot.js";
import { normalizeUrl, rawFeedUrl, subscriptionFor } from "./subscription.js";
import { readFeedConfig } from "./feed-config.js";
import type { FeedConfig, FeedMediaType } from "./types.js";

const CONFIGS_DIR = join(import.meta.dir, "..", "configs");

const DISCOVERY_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.8",
};

export interface GitHubInfo {
  owner: string;
  repo: string;
}

interface ExistingFeed {
  config: FeedConfig;
  feedUrl: string;
  kind: "native" | "generated";
}

interface DiscoveredFeed {
  url: string;
  home?: string;
  self?: string;
  quiet: boolean;
  mediaType: FeedMediaType;
  title?: string;
  description?: string;
  language?: string;
  author?: string;
}

export { normalizeUrl };

function loadConfigs(): FeedConfig[] {
  if (!existsSync(CONFIGS_DIR)) return [];
  return readdirSync(CONFIGS_DIR)
    .filter((file) => file.endsWith(".json"))
    .map((file) => readFeedConfig(join(CONFIGS_DIR, file)));
}

function githubKey(info: GitHubInfo): string {
  return `${info.owner}/${info.repo}`.toLowerCase();
}

function configGitHubInfo(config: FeedConfig): GitHubInfo | null {
  if (config.parserMode === "github-releases") {
    return {
      owner: config.githubReleasesExtraction.owner,
      repo: config.githubReleasesExtraction.repo,
    };
  }
  return parseGitHubUrl(config.url);
}

// Requests and redirects can still refer to the pre-migration addresses.
const legacySources = new Map([
  ["https://monzo.com/feed.xml", "monzo-blog"],
  ["https://share.google/DVO0e53D9NBLGntfT", "monzo-blog"],
  ["https://windsurf.com/blog", "windsurf"],
  ["https://windsurf.com/feed.xml", "windsurf"],
]);

function findExistingFeed(url: string, configs: FeedConfig[]): ExistingFeed | null {
  const requested = normalizeUrl(url);
  const requestedGitHub = parseGitHubUrl(url);
  for (const config of configs) {
    const source = normalizeUrl(config.url);
    const feedUrl = subscriptionFor(config).href;
    const hosted = config.parserMode !== "external" && requested === `https://rss.funsites.app/feeds/${config.name}.xml`;
    const upstream = config.parserMode === "rss" || config.parserMode === "external"
      ? normalizeUrl(config.rssExtraction.feedUrl)
      : "";
    const configGitHub = configGitHubInfo(config);
    const sameGitHubRepo = requestedGitHub && configGitHub
      ? githubKey(requestedGitHub) === githubKey(configGitHub)
      : false;
    if (requested === source || requested === upstream || sameGitHubRepo || hosted ||
        legacySources.get(requested) === config.name || requested === normalizeUrl(feedUrl)) {
      return {
        config,
        feedUrl,
        kind: config.parserMode === "external" ? "native" : "generated",
      };
    }
  }
  return null;
}

function webUrl(raw?: string, base?: string): URL | undefined {
  const url = raw && URL.parse(raw, base);
  if (url && /^https?:$/.test(url.protocol) && !url.username && !url.password) return url;
}

function parseHome(raw: string | undefined, feedUrl: string) {
  const home = webUrl(raw, feedUrl);
  if (home && normalizeUrl(home.href) !== normalizeUrl(feedUrl)) return home.href;
}

async function readFeed(xml: string, url: string, doc = cheerio.load(xml, { xml: true })): Promise<DiscoveredFeed> {
  const parsed = await parsePublishedFeed(xml);
  const atom = doc.root().children("feed");
  const self = webUrl(doc('feed > link[rel="self"], channel > atom\\:link[rel="self"]').first().attr("href"), url);
  const home = parseHome(atom.length
    ? atom.children('link[rel="alternate"], link:not([rel])').first().attr("href")
    : parsed.link, url);
  // YouTube exposes the channel in both the subscription and the Atom identity.
  const target = new URL(url);
  for (const key of ["channel_id", "playlist_id"]) {
    const id = target.searchParams.get(key);
    if (id && self?.searchParams.has(key) && self.searchParams.get(key) !== id) {
      throw new Error("Subscription identifier differs from the feed");
    }
  }
  const channel = target.searchParams.get("channel_id");
  if (channel && atom.length) {
    const declared = atom.children("yt\\:channelId").text().trim();
    const canonical = home && new URL(home).pathname.match(/^\/channel\/([^/]+)/)?.[1];
    if ((canonical && canonical !== channel) ||
        (declared && declared !== channel && "UC" + declared !== channel)) {
      throw new Error("Atom channel differs from the subscription URL");
    }
  }
  return {
    url,
    home,
    quiet: publicationPattern(parsed.items.map(item => ({ date: item.isoDate })), Date.now()).quiet,
    self: self?.origin === target.origin ? self.href : undefined,
    mediaType: atom.length ? "application/atom+xml" : "application/rss+xml",
    title: parsed.title?.trim(),
    description: parsed.description?.trim(),
    language: parsed.language?.trim(),
    author: (parsed.creator || parsed.author)?.trim(),
  };
}

export async function validateFeedCandidate(feedUrl: string): Promise<DiscoveredFeed | null> {
  try {
    const res = await fetchSource(feedUrl, {
      headers: DISCOVERY_HEADERS,
      signal: AbortSignal.timeout(12_000),
      redirect: "follow",
    });
    if (!res.ok) return null;
    return await readFeed(await res.text(), res.url || feedUrl);
  } catch (error) {
    if (error instanceof SourceCertificateError) console.warn(`⚠️  ${error.message}`);
    return null;
  }
}

function advertisedFeeds(page: URL, html: string): string[] {
  const $ = cheerio.load(html);
  const urls = new Set<string>();
  const base = webUrl($("base[href]").first().attr("href"), page.href)?.href ?? page.href;
  $("link[rel~='alternate' i]").each((_, el) => {
    if (!/application\/(?:rss\+xml|atom\+xml|xml)|text\/xml/i.test($(el).attr("type") ?? "")) return;
    const url = webUrl($(el).attr("href"), base);
    if (url && !/\/comments\/feed(?:\/|$)/i.test(url.pathname)) urls.add(url.href);
  });
  return [...urls];
}

function scopedFeeds(page: URL): string[] {
  // A search parameter may be the only channel identifier.
  if (new URL(normalizeUrl(page.href)).search) return [];
  const root = page.origin + page.pathname.replace(/\/+$/, "");
  return ["/rss", "/rss/", "/feed", "/feed/", "/feed.xml", "/rss.xml", "/atom.xml", "/index.xml"]
    .map(path => root + path);
}

function matchesPage(page: URL, feed: DiscoveredFeed): boolean {
  const requested = new URL(normalizeUrl(page.href));
  const target = new URL(feed.url);
  const home = feed.home && new URL(normalizeUrl(feed.home));
  if (home && home.href === requested.href) return true;
  if (target.origin !== requested.origin || (home && home.origin !== requested.origin)) return false;
  // A publisher's site-wide feed often appears in the header of every topic.
  // Require evidence that this subscription belongs to the requested section.
  if (requested.search) return false;
  if (requested.pathname === "/") return !home || home.pathname === "/";
  if (home) return false;
  if (requested.pathname.startsWith("/channel/")) {
    return target.searchParams.get("channel_id") === requested.pathname.split("/")[2];
  }
  return target.pathname.startsWith(requested.pathname + "/");
}

/**
 * Try to extract GitHub owner/repo from a URL.
 */
export function parseGitHubUrl(raw: string): GitHubInfo | null {
  try {
    const url = new URL(raw);
    if (!["github.com", "www.github.com"].includes(url.hostname.toLowerCase())) {
      return null;
    }
    if (/^\/[^/]+\/[^/]+\/.+\.(atom|rss|xml)$/i.test(url.pathname)) return null;
    const [owner, rawRepo] = url.pathname.split("/").filter(Boolean);
    const repo = rawRepo?.replace(/\.git$/i, "");
    if (!owner || !repo || !/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) {
      return null;
    }
    return { owner, repo };
  } catch {
    return null;
  }
}

interface GitHubReleaseShape {
  draft?: boolean;
  prerelease?: boolean;
}

export function shouldIncludePrereleases(releases: GitHubReleaseShape[]): boolean {
  const published = releases.filter((release) => !release.draft);
  return published.length > 0 && !published.some((release) => !release.prerelease);
}

function uniqueConfigName(preferred: string, info?: GitHubInfo, sourceUrl?: string): string {
  const configs = loadConfigs();
  if (!configs.some((config) => config.name === preferred)) return preferred;

  const alternatives: string[] = [];
  if (info) alternatives.push(`${info.owner}-${info.repo}-releases`);
  if (sourceUrl) {
    const parsed = new URL(sourceUrl);
    const path = parsed.pathname.split("/").filter(Boolean).join("-");
    if (path) alternatives.push(`${preferred}-${path}`);
  }

  for (const candidate of alternatives) {
    const sanitized = sanitizeName(candidate);
    if (!configs.some((config) => config.name === sanitized)) return sanitized;
  }

  for (let suffix = 2; ; suffix++) {
    const candidate = `${preferred}-${suffix}`;
    if (!configs.some((config) => config.name === candidate)) return candidate;
  }
}

async function addGitHubReleasesFeed(info: GitHubInfo): Promise<void> {
  const { owner, repo } = info;
  const name = uniqueConfigName(sanitizeName(`${repo}-releases`), info);

  console.log(`\n🔍 Detected GitHub repo: ${owner}/${repo}`);
  console.log("📦 Fetching releases...");

  const json = await fetchGitHubAPI(owner, repo, 50);
  const releases = JSON.parse(json) as GitHubReleaseShape[];
  const published = releases.filter((release) => !release.draft);
  if (published.length === 0) {
    throw new Error(`No published releases found for ${owner}/${repo}`);
  }
  const includePrerelease = shouldIncludePrereleases(releases);
  console.log(`✅ Fetched releases from API`);
  if (includePrerelease) {
    console.log("ℹ️  This repository only publishes prereleases; including them in the feed");
  }

  // Build config
  const config: FeedConfig = {
    name,
    url: `https://github.com/${owner}/${repo}/releases`,
    feed: {
      title: `${repo} Releases`,
      description: `GitHub releases for ${owner}/${repo}`,
      language: "en",
      author: owner,
    },
    parserMode: "github-releases",
    githubReleasesExtraction: {
      owner,
      repo,
      includePrerelease,
      limit: 50,
    },
    createdAt: new Date().toISOString(),
  };

  const prepared = await prepareFeed(config, { source: json });
  if ("reason" in prepared) throw new Error(prepared.reason);
  for (const warning of prepared.warnings) console.warn(`⚠️  ${warning}`);
  savePreparedFeed(config, prepared, true);

  console.log(`\n✅ Feed added successfully!`);
  console.log(`   Config: configs/${name}.json`);
  console.log(`   Feed:   feeds/${name}.xml`);
  console.log(`   Items:  ${prepared.publishedCount}`);
  console.log(
    `\n📖 Subscribe: https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/${name}.xml`
  );
  process.stdout.write("result=new_generated\n");
  process.stdout.write(`config_name=${name}\n`);
  process.stdout.write(`feed_url=${rawFeedUrl(name)}\n`);
}

async function discoverExistingRSS(url: string): Promise<DiscoveredFeed | null> {
  const res = await fetchSource(url, {
    headers: DISCOVERY_HEADERS,
    signal: AbortSignal.timeout(15_000),
    redirect: "follow",
  });
  if (!res.ok) return null;
  const page = new URL(res.url || url);
  const body = await res.text();
  const doc = cheerio.load(body, { xml: true });
  if (doc.root().children("rss, feed, rdf\\:RDF").length) {
    return readFeed(body, page.href, doc);
  }

  const advertised = advertisedFeeds(page, body);
  // An ambiguous directory needs review. Never guess the first of many feeds.
  if (advertised.length > 8) return null;
  const matches = new Map<string, DiscoveredFeed>();
  for (const candidate of advertised) {
    const feed = await validateFeedCandidate(candidate);
    if (feed && matchesPage(page, feed)) matches.set(normalizeUrl(feed.self ?? feed.url), feed);
  }
  if (matches.size > 1) return null;
  const [declared] = matches.values();
  if (declared) return { ...declared, home: page.href };

  for (const candidate of scopedFeeds(page)) {
    const feed = await validateFeedCandidate(candidate);
    if (feed && matchesPage(page, feed)) return { ...feed, home: page.href };
  }
  return null;
}

export async function resolveRequest(url: string, configs: FeedConfig[]) {
  const existing = findExistingFeed(url, configs);
  if (existing) return { kind: "existing", existing } as const;
  const repo = parseGitHubUrl(url);
  if (repo) return { kind: "github", repo } as const;
  const feed = await discoverExistingRSS(url);
  if (!feed) return { kind: "agentic_fallback" } as const;
  const matched = findExistingFeed(feed.url, configs) ?? (feed.self && findExistingFeed(feed.self, configs));
  if (matched) return { kind: "existing", existing: matched } as const;
  // An existing publisher page with a different subscription needs review.
  if (feed.quiet || (feed.home && findExistingFeed(feed.home, configs))) return { kind: "agentic_fallback" } as const;
  return { kind: "new_native", feed } as const;
}

async function main() {
  const url = process.argv[2];
  if (!url || !/^https?:\/\//.test(url)) {
    console.error("Usage: bun run src/add-smart.ts <url>");
    console.error("  Supports: GitHub repositories and pages with native RSS/Atom feeds");
    process.exit(1);
  }

  const result = await resolveRequest(url, loadConfigs());
  if (result.kind === "existing") {
    const { existing } = result;
    if (subscriptionFor(existing.config).paused) {
      process.stdout.write("result=existing_paused\n");
      return;
    }
    console.log(`\n✅ Existing feed already configured: ${existing.config.name}`);
    console.log(`📖 Subscribe: ${existing.feedUrl}`);
    process.stdout.write(`existing_feed_url=${existing.feedUrl}\n`);
    process.stdout.write(`existing_config_name=${existing.config.name}\n`);
    process.stdout.write(`existing_feed_kind=${existing.kind}\n`);
    process.stdout.write("result=existing\n");
    return;
  }

  if (result.kind === "github") {
    await addGitHubReleasesFeed(result.repo);
    return;
  }

  if (result.kind === "new_native") {
    const existingFeed = result.feed;
    console.log(`\n✅ Native RSS feed found: ${existingFeed.url}`);
    // Create minimal config for README tracking (parserMode=external, no generated feed file)
    const name = uniqueConfigName(deriveConfigName(url), undefined, url);
    const hostname = new URL(url).hostname;
    const config: FeedConfig = {
      name,
      url: existingFeed.home ?? existingFeed.url,
      feed: {
        title: existingFeed.title || hostname,
        description: existingFeed.description || "",
        language: existingFeed.language || "en",
        author: existingFeed.author || hostname,
      },
      parserMode: "external",
      rssExtraction: { feedUrl: existingFeed.url, mediaType: existingFeed.mediaType },
      createdAt: new Date().toISOString(),
    };
    mkdirSync(CONFIGS_DIR, { recursive: true });
    writeFileSync(join(CONFIGS_DIR, `${name}.json`), JSON.stringify(config, null, 2));
    console.log(`   Config: configs/${name}.json (external)`);
    console.log(`📖 Subscribe: ${existingFeed.url}`);
    process.stdout.write(`native_feed_url=${existingFeed.url}\n`);
    process.stdout.write(`config_name=${name}\n`);
    process.stdout.write(`feed_url=${existingFeed.url}\n`);
    process.stdout.write("result=new_native\n");
    return;
  }

  console.log("ℹ️  No single matching RSS/Atom feed could be confirmed; deterministic handling is not available.");
  console.log("   Apply the agentic-feed label or run Add Feed (Agentic Fallback) manually.");
  process.stdout.write("result=agentic_fallback\n");
  process.stdout.write("fallback_reason=no_native_feed\n");
}

function sanitizeName(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function deriveConfigName(url: string): string {
  const parsed = new URL(url);
  const parts = parsed.hostname.split(".");
  const slug = parts.length > 2
    ? parts.slice(-2).join("-")
    : parts.join("-");
  return sanitizeName(slug);
}

if (import.meta.main) {
  main().catch((err) => {
    console.error("Fatal:", err.message);
    process.exit(1);
  });
}
