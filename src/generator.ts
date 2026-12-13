/**
 * Article[] → RSS 2.0 XML using the `feed` library.
 */

import { load } from "cheerio";
import { Feed } from "feed";
import { rawFeedUrl } from "./subscription.js";
import type { Article, FeedConfig } from "./types.js";

const MAX_ITEMS = 50; // Limit RSS feed to 50 most recent items

export function selectFeedItems(articles: Article[]): Article[] {
  return [...articles]
    .sort((a, b) => (b.date?.getTime() ?? 0) - (a.date?.getTime() ?? 0))
    .slice(0, MAX_ITEMS);
}

export function renderRSS(
  articles: Article[],
  config: FeedConfig,
  issuedGuids: ReadonlyMap<string, string> = new Map(),
): string {
  const siteUrl = config.url;
  const fallbackDate = new Date(config.createdAt || "2026-01-01T00:00:00Z");
  const latestDate = articles.find((a) => a.date)?.date || fallbackDate;

  const feed = new Feed({
    title: config.feed.title,
    description: config.feed.description,
    id: siteUrl,
    link: siteUrl,
    language: config.feed.language,
    feedLinks: { rss: rawFeedUrl(config.name) },
    copyright: "",
    author: config.feed.author
      ? { name: config.feed.author }
      : undefined,
    updated: latestDate,
    generator: "ai-rss-feeds (https://github.com/leontloveless/ai-rss-feeds)",
  });

  for (const article of articles) {
    feed.addItem({
      title: article.title,
      id: issuedGuids.get(article.link) ?? article.link,
      link: article.link,
      description: article.description || "",
      content: article.content,
      date: article.date || fallbackDate,
    });
  }

  const xml = feed.rss2();
  if (!articles.some(({ link }) => issuedGuids.has(link) && issuedGuids.get(link) !== link)) return xml;
  const $ = load(xml, { xmlMode: true });
  $("item > guid").each((index, guid) => {
    if ($(guid).text() !== articles[index].link) $(guid).attr("isPermaLink", "false");
  });
  return $.xml();
}

export function generateRSS(articles: Article[], config: FeedConfig): string {
  return renderRSS(selectFeedItems(articles), config);
}
