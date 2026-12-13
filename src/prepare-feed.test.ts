import { readFileSync } from "node:fs";
import { expect, test } from "bun:test";
import RSSParser from "rss-parser";
import { readFeedConfig } from "./feed-config.js";
import { prepareFeed } from "./prepare-feed.js";

const config = readFeedConfig("configs/groq-news.json");
if (config.parserMode !== undefined && config.parserMode !== "css") throw new Error("Expected a CSS fixture");

test("date enrichment keeps unfilled articles in the candidate and probes the sorted publication window", async () => {
  const fixture = { ...config, selectors: { ...config.selectors, articleList: "article" } };
  const source = Array.from({ length: 25 }, (_, index) =>
    `<article><h2>Item ${index}</h2><a href="/news/${index}">Open</a></article>`,
  ).join("");
  const probes: string[] = [];
  const result = await prepareFeed(fixture, {
    source,
    checkLink: async link => { probes.push(link); return true; },
    loadDate: async ({ link }) => link.endsWith("/4") ? new Date("2026-12-09") : undefined,
  });
  if ("reason" in result) throw new Error(result.reason);
  expect(result.articles).toHaveLength(25);
  expect(result.publishedCount).toBe(25);
  expect(probes).toEqual([4, 0, 1].map(index => `https://groq.com/news/${index}`));
});

test("Groq preparation preserves issued GUIDs and respects the 50-item window", async () => {
  const source = readFileSync("src/fixtures/groq-news.html", "utf8");
  const publishedXml = readFileSync("feeds/groq-news.xml", "utf8");
  const result = await prepareFeed(config, { source, publishedXml, checkLink: async () => true });
  if ("reason" in result) throw new Error(result.reason);
  const current = await new RSSParser().parseString(result.xml);
  const history = new Map((await new RSSParser().parseString(publishedXml)).items.map(({ link, guid }) => [link, guid]));
  expect(current.items).toHaveLength(2);
  expect(current.items.map(({ guid }) => guid)).toEqual(current.items.map(({ link }) => history.get(link) ?? link));
  expect(current.items.map(({ isoDate }) => isoDate)).toEqual(["2026-10-15T00:00:00.000Z", "2026-08-17T00:00:00.000Z"]);

  const synthetic = Array.from({ length: 51 }, (_, index) => `<li data-post-key="${index}">
    <h2>Item ${index}</h2><time>October 15, 2026</time><a href="/articles/${index}">Open</a></li>`).join("");
  const large = await prepareFeed(config, { source: `<ul>${synthetic}</ul>`, checkLink: async () => true });
  if ("reason" in large) throw new Error(large.reason);
  expect(large.articles).toHaveLength(51);
  expect((await new RSSParser().parseString(large.xml)).items).toHaveLength(50);
});

test("an issued custom GUID remains the same when regenerating the matching link", async () => {
  const source = readFileSync("src/fixtures/groq-news.html", "utf8");
  const publishedXml = readFileSync("feeds/groq-news.xml", "utf8").replace(
    /<guid>([^<]+meta-s-muse-spark[^<]+)<\/guid>/,
    '<guid isPermaLink="false">historical-item-id</guid>',
  );
  const result = await prepareFeed(config, { source, publishedXml, checkLink: async () => true });
  if ("reason" in result) throw new Error(result.reason);
  expect(result.xml).toContain('<guid isPermaLink="false">historical-item-id</guid>');
});
