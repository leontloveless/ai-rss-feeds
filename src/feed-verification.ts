import { readFile } from "node:fs/promises";
import RSSParser from "rss-parser";
import { fetchSource } from "./fetcher.js";

const parser = new RSSParser();

function httpUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Expected an HTTP(S) URL");
  }
  return url;
}

export async function parsePublishedFeed(xml: string) {
  const feed = await parser.parseString(xml);
  if (!feed.items.length) {
    throw new Error("Feed has no items");
  }
  const hasArticleLink = feed.items.slice(0, 3).some(({ link }) => {
    try {
      httpUrl(link ?? "");
      return true;
    } catch {
      return false;
    }
  });
  if (!hasArticleLink) {
    throw new Error("No absolute HTTP(S) article link among the first three items");
  }
  return feed;
}

export async function inspectNativeFeed(rawUrl: string) {
  const url = httpUrl(rawUrl).href;
  const response = await fetchSource(url, {
    headers: {
      "User-Agent": "ai-rss-feeds/1.0",
      Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new Error(`Failed to fetch ${url}: HTTP ${response.status}`);
  }
  const feed = await parsePublishedFeed(await response.text());
  const preview = [];
  for (const item of feed.items) {
    const link = URL.parse(item.link ?? "");
    if (!link || !["http:", "https:"].includes(link.protocol) || !item.title?.trim()) continue;
    const time = Date.parse(item.isoDate ?? item.pubDate ?? "");
    preview.push({
      title: item.title.trim().slice(0, 500),
      link: link.href,
      date: Number.isFinite(time) ? new Date(time).toISOString() : undefined,
    });
  }
  preview.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  return { url: httpUrl(response.url || url).href, itemCount: feed.items.length, preview: preview.slice(0, 5) };
}

if (import.meta.main) {
  const [mode, target, ...extra] = process.argv.slice(2);
  try {
    if ((mode !== "--file" && mode !== "--url") || !target || extra.length) {
      throw new Error("Usage: bun run src/feed-verification.ts (--file <feed.xml> | --url <feed-url>)");
    }
    const itemCount = mode === "--file"
      ? (await parsePublishedFeed(await readFile(target, "utf8"))).items.length
      : (await inspectNativeFeed(target)).itemCount;
    console.log(itemCount);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`Feed verification failed: ${message.replace(/[\r\n]+/g, " ")}`);
    process.exitCode = 1;
  }
}
