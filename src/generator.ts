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
  const latestDate = articles.find((a) => a.date)?.date;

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
      // The feed library requires a Date. Remove the element below if the date is unknown.
      date: article.date ?? new Date(0),
    });
  }

  const xml = feed.rss2();
  if (latestDate && articles.every(({ link, date }) => date && (issuedGuids.get(link) ?? link) === link)) return xml;
  const $ = load(xml, { xmlMode: true });
  function removeDate(field: ReturnType<typeof $>) {
    const indent = field[0]?.prev;
    if (indent?.type === "text" && !indent.data.trim()) $(indent).remove();
    field.remove();
  }
  if (!latestDate) removeDate($("channel > lastBuildDate"));
  $("channel > item").each((index, item) => {
    const guid = $(item).children("guid");
    if (guid.text() !== articles[index].link) guid.attr("isPermaLink", "false");
    if (!articles[index].date) removeDate($(item).children("pubDate"));
  });
  return $.xml();
}

export function generateRSS(articles: Article[], config: FeedConfig): string {
  return renderRSS(selectFeedItems(articles), config);
}
