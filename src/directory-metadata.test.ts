import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { directoryMetadata, relatedFeeds } from "./directory-metadata.js";
import { catalogSlug } from "./feed-catalog.js";
import { readFeedConfig } from "./feed-config.js";
import { topics } from "./topics.js";
import type { FeedConfig } from "./types.js";

const catalog = readdirSync("configs").filter(file => file.endsWith(".json"))
  .map(file => readFeedConfig(`configs/${file}`))
  .filter(config => !config.subscriptionPaused && catalogSlug(config.name) === config.name)
  .map(config => ({ slug: config.name, ...directoryMetadata(config) }));
const recommendations = relatedFeeds(catalog);
const slugs = (slug: string) => recommendations.get(slug)!.map(source => source.slug);

test("format and provider are independent of the content a reader follows", () => {
  const metadata = (slug: string) => directoryMetadata(readFeedConfig(`configs/${slug}.json`));
  expect(metadata("anthropic")).toMatchObject({ type: "News", provider: "Generated" });
  expect(metadata("openai-com")).toMatchObject({ type: "News", provider: "Publisher" });
  expect(metadata("windsurf")).toMatchObject({ type: "Blog", provider: "Mirror" });
  expect(metadata("roku-com")).toMatchObject({ type: "Blog", provider: "Publisher", language: "English" });
  expect(metadata("youtube-com")).toMatchObject({ type: "Video", provider: "Publisher" });
  expect(metadata("podcast")).toMatchObject({ type: "Podcast", provider: "Generated", language: "Japanese" });
  expect(metadata("kubernetes-releases")).toMatchObject({ type: "Release", provider: "GitHub" });
  expect(metadata("kubernetes-releases").aliases).toContain("K8s");
  expect(metadata("claude-code-releases").aliases).toContain("Claude Code");
  expect(metadata("offmedian-com").language).toBe("English & Chinese");
  expect(metadata("offmedian-com").aliases).toContain("中文");
  expect(metadata("podcast").aliases).toContain("日本語");
  expect(metadata("fintualist").language).toBe("Spanish");
  expect(metadata("wenweipo").language).toBe("Chinese");
});

test("new feeds get useful metadata without a hand-written alias or topic", () => {
  const source = {
    name: "example", url: "https://example.com/", createdAt: "2026-11-01T00:00:00Z",
    feed: { title: "Journal", description: "", language: "pt-BR" },
  };
  const publisher: FeedConfig = { ...source, parserMode: "external", rssExtraction: { feedUrl: "https://example.com/rss" } };
  expect(directoryMetadata(publisher)).toMatchObject({ type: "Blog", provider: "Publisher", language: "Portuguese" });
  expect(directoryMetadata({ ...publisher, rssExtraction: { feedUrl: "https://www.youtube.com/feeds/videos.xml" } }).type)
    .toBe("Video");
  expect(directoryMetadata({ ...source, parserMode: "changelog" })).toMatchObject({ type: "Changelog", provider: "Generated" });
  const release = directoryMetadata({
    ...source, parserMode: "github-releases", githubReleasesExtraction: { owner: "org", repo: "some-tool" },
  });
  expect(release.aliases).toContain("org/some-tool");
  expect(release.aliases).toContain("some tool");
});

test("companion feeds come first even when curated into different topics", () => {
  expect(slugs("claude-code-releases").slice(0, 2)).toEqual(["claude", "anthropic"]);
  expect(slugs("claude-code-releases")).toContain("cursor-blog");
  expect(slugs("cursor-blog")).toContain("claude-code-releases");
  expect(slugs("claude")).toContain("anthropic");
  expect(slugs("anthropic")).toContain("claude");
  expect(slugs("grafana-releases")[0]).toBe("mcp-grafana-releases");
  expect(slugs("grafana-releases")).toContain("prometheus-releases");
  expect(slugs("wenweipo")).toContain("wenweipo-hongkong");
});

test("topic members share exposure and recommendations are independent of display order", () => {
  const reversed = relatedFeeds([...catalog].reverse());
  const linked = new Set<string>();
  for (const [slug, items] of recommendations) {
    expect(items).toEqual(reversed.get(slug)!);
    expect(items.length).toBeLessThanOrEqual(4);
    expect(new Set(items).size).toBe(items.length);
    for (const item of items) {
      expect(item.slug).not.toBe(slug);
      expect(catalog).toContain(item);
      linked.add(item.slug);
    }
  }
  for (const topic of topics) {
    const members = catalog.filter(source => Object.hasOwn(topic.feeds, source.slug));
    if (members.length < 2) continue;
    expect(members.filter(source => !linked.has(source.slug))).toEqual([]);
  }
});

test("unavailable companions and unrelated feeds stay out of recommendations", () => {
  const unrelated = { slug: "unlisted", type: "Blog", provider: "Generated" };
  const subset = [...catalog.filter(source => ["claude", "cursor-blog"].includes(source.slug)), unrelated];
  const graph = relatedFeeds(subset);
  expect(graph.get("claude")?.map(source => source.slug)).toEqual(["cursor-blog"]);
  expect(graph.get("unlisted")).toEqual([]);
});
