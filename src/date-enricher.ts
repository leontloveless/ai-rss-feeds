/**
 * Enrich articles with dates by fetching their detail pages.
 * Only runs when articles lack dates from the list page.
 * Checks <meta property="article:published_time"> and JSON-LD datePublished.
 */

import type { Article } from "./types.js";
import { fetchHTML } from "./fetcher.js";
import { parsePublicationDate } from "./parser.js";

const MAX_ARTICLES = 20; // Only enrich top N articles
const CONCURRENCY = 5; // Parallel fetches

/**
 * Extract published date from an article's detail page HTML.
 */
function extractDateFromDetailPage(html: string): Date | undefined {
  // 1. <meta property="article:published_time" content="...">
  const metaMatch = html.match(
    /property="article:published_time"\s+content="([^"]+)"/
  );
  if (metaMatch) {
    const { date } = parsePublicationDate(metaMatch[1]);
    if (date) return date;
  }

  // 2. JSON-LD datePublished
  const jsonLdMatch = html.match(/"datePublished"\s*:\s*"([^"]+)"/);
  if (jsonLdMatch) {
    const { date } = parsePublicationDate(jsonLdMatch[1]);
    if (date) return date;
  }

  // 3. <time datetime="...">
  const timeMatch = html.match(/<time[^>]+datetime="([^"]+)"/);
  if (timeMatch) {
    return parsePublicationDate(timeMatch[1]).date;
  }

  return undefined;
}

/**
 * Fetch a single article's date from its detail page.
 */
async function fetchArticleDate(article: Article): Promise<Date | undefined> {
  try {
    const html = await fetchHTML(article.link, 10_000, 1);
    return extractDateFromDetailPage(html);
  } catch {
    return undefined;
  }
}

/**
 * Process a batch of articles with concurrency control.
 */
async function processBatch<T, R>(
  items: T[],
  concurrency: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);
    const batchResults = await Promise.all(batch.map(fn));
    results.push(...batchResults);
  }
  return results;
}

export async function enrichDates(
  articles: Article[],
  loadDate = fetchArticleDate,
): Promise<Article[]> {
  const missing = articles.filter(article => !article.date && !article.dateMonth);
  if (missing.length <= articles.length / 2) return articles;
  const undated = missing.slice(0, MAX_ARTICLES);
  const dates = await processBatch(undated, CONCURRENCY, loadDate);
  const byLink = new Map(undated.map(({ link }, index) => [link, dates[index]]));
  return articles.map(article => {
    const date = byLink.get(article.link);
    return date ? { ...article, date } : article;
  });
}
