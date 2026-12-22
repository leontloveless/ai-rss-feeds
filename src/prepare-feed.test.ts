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

const card = (slug: string, published = "") =>
  `<li data-post-key="${slug}"><a href="/${slug}"><h2>${slug}</h2></a><time>${published}</time></li>`;
const reachable = async () => true;

test("dates survive a second refresh when an entry leaves the detail lookup window", async () => {
  const first = await prepareFeed(config, {
    source: card("original"),
    checkLink: reachable,
    loadDate: async () => new Date("2025-09-03T04:05:06Z"),
  });
  if ("reason" in first) throw new Error(first.reason);
  const lookedUp: string[] = [];
  const next = await prepareFeed(config, {
    source: Array.from({ length: 20 }, (_, i) => card(String(i))).join("") + card("original"),
    publishedXml: first.xml,
    checkLink: reachable,
    loadDate: async ({ link }) => { lookedUp.push(link); return undefined; },
  });
  if ("reason" in next) throw new Error(next.reason);
  expect(lookedUp).toHaveLength(20);
  expect(lookedUp).not.toContain("https://groq.com/original");
  const { items } = await new RSSParser().parseString(next.xml);
  expect(items.filter(item => item.pubDate)).toHaveLength(1);
  expect(items[0]).toMatchObject({ guid: "https://groq.com/original", isoDate: "2025-09-03T04:05:06.000Z" });
});

test("month-only dates and legacy registration times never become article dates", async () => {
  const previous = [
    ["unknown", "Thu, 12 Mar 2026 10:15:30 GMT"],
    ["month", "Tue, 01 Dec 2026 00:00:00 GMT"],
    ["missing", ""],
  ].map(([key, date]) => `<item><link>https://groq.com/${key}</link><guid>${key}</guid>
    ${date ? `<pubDate>${date}</pubDate>` : ""}</item>`).join("");
  const prepared = await prepareFeed({ ...config, createdAt: "2026-03-12T10:15:30.456Z" }, {
    source: card("unknown") + card("month", "December 2026") + card("missing") + card("iso", "2026-11"),
    publishedXml: `<rss version="2.0"><channel>${previous}</channel></rss>`,
    checkLink: reachable,
    loadDate: async () => undefined,
  });
  if ("reason" in prepared) throw new Error(prepared.reason);
  expect(prepared.articles.map(item => item.dateMonth)).toEqual([undefined, "2026-12", undefined, "2026-11"]);
  expect(prepared.xml).not.toContain("<pubDate>");
  expect(prepared.xml).not.toContain("<lastBuildDate>");
  expect(prepared.xml).toContain('<guid isPermaLink="false">unknown</guid>');
});

test("a feed with one unreachable item cannot replace a successful publication", async () => {
  const result = await prepareFeed(config, { source: card("only", "2025-08-12"), checkLink: async () => false });
  expect(result).toMatchObject({ stage: "verify", reason: "1/1 links unreachable" });
});

test("a collapsed list fails verification but a full news turnover is allowed", async () => {
  const knownLinks = Array.from({ length: 50 }, (_, index) => `https://groq.com/old-${index}`);
  const baseline = { countVersion: 2 as const, articleCount: 50, knownLinks, lastSuccess: "2025-08-01", consecutiveErrors: 0 };
  const source = card("new", "2025-08-12");
  const collapsed = await prepareFeed(config, { source, baseline, checkLink: reachable });
  expect(collapsed).toMatchObject({ stage: "verify", reason: expect.stringContaining("50 → 1") });
  const turnover = await prepareFeed(config, {
    source: knownLinks.map((_, i) => card(`new-${i}`, "2025-08-12")).join(""),
    baseline, checkLink: reachable,
  });
  expect(turnover).toMatchObject({ publishedCount: 50 });
});

test("reuses issued dates before spending the detail lookups on new entries", async () => {
  const prior = await prepareFeed(config, {
    source: card("old", "2026-12-20") + card("older", "2026-11-02"),
    checkLink: reachable,
  });
  if ("reason" in prior) throw new Error(prior.reason);
  const lookups: string[] = [];
  const next = await prepareFeed(config, {
    source: card("old") + card("new") + card("older"),
    publishedXml: prior.xml.replace("<guid>https://groq.com/old</guid>", '<guid isPermaLink="false">issued-old</guid>'),
    checkLink: reachable,
    loadDate: async ({ link }) => {
      lookups.push(link);
      return new Date("2026-12-21T23:30:00-05:00");
    },
  });
  if ("reason" in next) throw new Error(next.reason);
  expect(lookups).toEqual(["https://groq.com/new"]);
  const { items } = await new RSSParser().parseString(next.xml);
  expect(items.map(({ guid, isoDate }) => [guid, isoDate])).toEqual([
    ["https://groq.com/new", "2026-12-22T04:30:00.000Z"],
    ["issued-old", "2026-12-20T00:00:00.000Z"],
    ["https://groq.com/older", "2026-11-02T00:00:00.000Z"],
  ]);
});

test("records a conflicting list date while retaining the already published date", async () => {
  const prior = await prepareFeed(config, { source: card("entry", "2026-12-20"), checkLink: reachable });
  if ("reason" in prior) throw new Error(prior.reason);
  const result = await prepareFeed(config, {
    source: card("entry", "2026-12-21"), publishedXml: prior.xml, checkLink: reachable,
  });
  if ("reason" in result) throw new Error(result.reason);
  expect(result.articles[0].date?.toISOString()).toBe("2026-12-20T00:00:00.000Z");
  expect(result.warnings).toContain(
    "Publication date changed for https://groq.com/entry; kept 2026-12-20T00:00:00.000Z (list reported 2026-12-21T00:00:00.000Z).",
  );
});

test("publishes a month-only detail date as an undated RSS item", async () => {
  const result = await prepareFeed(config, {
    source: card("month"), checkLink: reachable, loadDate: async () => ({ dateMonth: "2026-12" }),
  });
  if ("reason" in result) throw new Error(result.reason);
  expect(result.articles[0].dateMonth).toBe("2026-12");
  expect(result.xml).not.toContain("<pubDate>");
});
