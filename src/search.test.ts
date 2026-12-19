import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { directoryMetadata } from "./directory-metadata.js";
import { catalogSlug } from "./feed-catalog.js";
import { readFeedConfig } from "./feed-config.js";
import { rawFeedUrl, subscriptionFor } from "./subscription.js";
import { topics } from "./topics.js";

type SearchRow = Record<string, string | undefined>;
const browserSearch = "../site/search.js";
const { searchScore, requestUrlFor }: {
  searchScore: (query: string, row: SearchRow) => number;
  requestUrlFor: (query: string, base: string) => string;
} = await import(browserSearch);

const configs = join(import.meta.dir, "../configs");
const rows = readdirSync(configs)
  .filter(file => file.endsWith(".json"))
  .map(file => readFeedConfig(join(configs, file)))
  .filter(config => config.name === catalogSlug(config.name))
  .map(config => {
    const slug = config.name;
    const local = config.parserMode === "external" ? undefined : `feeds/${slug}.xml`;
    const subscription = subscriptionFor(config, local && `https://rss.funsites.app/${local}`);
    const groups = topics.filter(group => Object.hasOwn(group.feeds, slug));
    const metadata = directoryMetadata(config);
    return {
      slug, title: config.parserMode === "github-releases"
        ? `${config.githubReleasesExtraction.owner}/${config.githubReleasesExtraction.repo}`
        : config.feed.title,
      search: [config.feed.description, ...groups.map(group => group.title)].join(" "),
      aliases: metadata.aliases.join("|"), type: metadata.type, provider: metadata.provider,
      topics: groups.map(group => group.id).join(" "),
      language: metadata.language, source: subscription.sourceUrl,
      feed: subscription.href, local, raw: local && rawFeedUrl(slug),
      upstream: config.parserMode === "rss" ? config.rssExtraction.feedUrl : undefined,
    };
  });

function matches(query: string) {
  return rows.map(row => ({ slug: row.slug, score: searchScore(query, row) }))
    .filter(({ score }) => score >= 0)
    .sort((a, b) => b.score - a.score)
    .map(({ slug }) => slug);
}

test("each subscription, original feed and local preview address selects its source", () => {
  expect(rows.length).toBeGreaterThan(0);
  for (const { slug, feed, local, raw, upstream } of rows) {
    const queries = [feed, raw, upstream, local];
    if (local) queries.push("/" + local, `http://127.0.0.1:4173/${local}`, `http://localhost:4173/site/${local}`);
    for (const value of queries) {
      if (value) expect(matches(value)).toEqual([slug]);
    }
  }
});

test("source pages, repository paths, domains and past addresses retain identity", () => {
  for (const row of rows) {
    if (row.source) expect(matches(row.source)[0]).toBe(row.slug);
  }
  for (const [query, expected] of [
    ["https://github.com/Anthropics/Claude-Code.git", "claude-code-releases"],
    ["github.com/anthropics/claude-code/", "claude-code-releases"],
    ["anthropics/claude-code", "claude-code-releases"],
    ["https://github.com/kubernetes/kubernetes/releases.atom", "kubernetes-releases"],
    ["https://openai.com/news/rss.xml?utm_source=reader#latest", "openai-com"],
    ["www.anthropic.com", "anthropic"],
    ["cloudflare.com", "cloudflare-com"],
    ["https://windsurf.com/feed.xml", "windsurf"],
    ["https://monzo.com/feed.xml", "monzo-blog"],
    ["https://share.google/DVO0e53D9NBLGntfT", "monzo-blog"],
    ["https://rss.funsites.app/feeds/paulgraham.xml", "paul-graham"],
    [rawFeedUrl("paulgraham"), "paul-graham"],
    [rawFeedUrl("anthropic").replace("/main/", "/refs/heads/main/"), "anthropic"],
  ]) expect(matches(query)[0]).toBe(expected);
  expect(matches("https://www.youtube.com/feeds/videos.xml?channel_id=different")).toEqual([]);
  expect(matches("https://other.com/feeds/anthropic.xml")).toEqual([]);
  expect(matches("news.com")).toEqual([]);
});

test("exact names and aliases outrank incidental mentions, preserving short and multilingual queries", () => {
  for (const [query, expected] of [
    ["subscribe to K8s feed", "kubernetes-releases"],
    ["RSS feed for Anthropic", "anthropic"],
    ["Claude", "claude"],
    ["Claude-Code RSS", "claude-code-releases"],
    ["ClaudeCode", "claude-code-releases"],
    ["RSS deep mind OPML", "deepmind-blog"],
    ["Devin", "windsurf"],
    ["windsurf", "windsurf"],
    ["Open AI", "openai-com"],
    ["文匯報", "wenweipo"],
    ["文汇香港", "wenweipo-hongkong"],
    ["金融番組", "podcast"],
    ["AI要約", "podcast"],
  ]) expect(matches(query)[0]).toBe(expected);
  expect(matches("AI")).toContain("openai-com");
  expect(matches("AI")).not.toContain("offmedian-com");
  expect(matches("  ")).toHaveLength(rows.length);
  expect(matches("RSS feed Subscribe OPML")).toHaveLength(rows.length);
  expect(matches("no such source")).toEqual([]);
  expect(searchScore("cafe", { aliases: "Café|Coffee" })).toBeGreaterThan(searchScore("cafe", { search: "Visits a cafe" }));
  expect(searchScore("engineering mirror", { topics: "engineering", provider: "mirror" })).toBeGreaterThanOrEqual(0);
});

const base = "https://github.com/leontloveless/ai-rss-feeds/issues/new?template=new_feed.yml";

test("a public source URL prefills only the issue form's URL field", () => {
  for (const query of [
    "https://example.com/blog", "http://example.org/科技", "https://github.com/owner/project",
    "https://www.youtube.com/feeds/videos.xml?channel_id=UC9HfQ0MtTxlmPBE0MVEV-yg",
  ]) {
    const target = new URL(requestUrlFor("  " + query + "  ", base));
    expect(target.origin + target.pathname).toBe(base.split("?")[0]);
    expect(Object.fromEntries(target.searchParams)).toEqual({ template: "new_feed.yml", url: query });
  }
});

test("private addresses, credentials, search text and sensitive query or fragment never enter the issue link", () => {
  for (const input of [
    "", "Anthropic", "example.com/blog", "https://example.com/ and others", "file:///etc/hosts",
    "https://localhost/feed", "http://127.1", "http://[::1]/", "http://10.0.0.1", "https://192.168.2.4",
    "https://server", "https://machine.local./", "https://wiki.internal", "https://host.lan",
    "https://user:secret@example.com", "https://name@example.com/feed", "https://example.com/#token",
    "https://example.com/feed?token=abc", "https://example.com/feed?custom=secret",
    "https://example.com/api_key/abc", "https://example.com/%3Fkey=abc",
    "https://www.youtube.com/feeds/videos.xml?channel_id=UC9HfQ0MtTxlmPBE0MVEV-yg&key=abc",
  ]) expect(requestUrlFor(input, base)).toBe(base);
  expect(requestUrlFor("private query", base + "&url=https%3A%2F%2Fexample.com")).toBe(base);
});
