import { load, type CheerioAPI } from "cheerio";
import { fetchHTML } from "./fetcher.js";
import { parsePublicationDate } from "./parser.js";
import { normalizeUrl } from "./subscription.js";
import type { Article } from "./types.js";

const MAX_ARTICLES = 20; // Only enrich top N articles
const CONCURRENCY = 5; // Parallel fetches

type Publication = Pick<Article, "date" | "dateMonth">;
export type DateLoader = (article: Article) => Promise<Date | Publication | undefined>;

function jsonLdArticles(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) return value.flatMap(jsonLdArticles);
  if (!value || typeof value !== "object") return [];
  const node = value as Record<string, unknown>;
  const types = Array.isArray(node["@type"]) ? node["@type"] : [node["@type"]];
  const nested = [node["@graph"], node.mainEntity].flatMap(jsonLdArticles);
  const isArticle = types.some(type => typeof type === "string" &&
    /(?:^|[/#:])(?:Article|NewsArticle|BlogPosting|TechArticle|ReportageNewsArticle)$/.test(type));
  return isArticle ? [node, ...nested] : nested;
}

function articleUrl(node: Record<string, unknown>, pageUrl: string): URL | null {
  const entity = node.mainEntityOfPage;
  const entityId = entity && typeof entity === "object" ? (entity as Record<string, unknown>)["@id"] : entity;
  const address = [node.url, entityId, node["@id"]].find(value => typeof value === "string" && value.trim());
  return typeof address === "string" ? URL.parse(address, pageUrl) : null;
}

function jsonLdDates($: CheerioAPI, pageUrl: string): unknown[] {
  const articles = $('script[type="application/ld+json"]').toArray().flatMap(script => {
    try {
      return jsonLdArticles(JSON.parse($(script).text()));
    } catch {
      return [];
    }
  });
  const page = normalizeUrl(pageUrl);
  const matching = articles.filter(node => {
    const address = articleUrl(node, pageUrl);
    return address ? normalizeUrl(address.href) === page : articles.length === 1 &&
      node.url === undefined && node.mainEntityOfPage === undefined && node["@id"] === undefined;
  });
  return matching.map(node => node.datePublished);
}

export function extractDateFromDetailPage(html: string, pageUrl: string): Publication | undefined {
  const $ = load(html);
  const primary = $("article").filter((_, node) => !$(node).parents("article, aside, nav, footer").length);
  const times = primary.length === 1
    ? primary.find('time[itemprop~="datePublished"][datetime]').toArray()
      .filter(node => $(node).closest("article")[0] === primary[0] && !$(node).parents("aside, nav, footer").length)
      .map(node => $(node).attr("datetime"))
    : [];
  const metadata = $('head meta[property="article:published_time"], head meta[name="article:published_time"]')
    .toArray().map(node => $(node).attr("content"));

  for (const values of [metadata, jsonLdDates($, pageUrl), times]) {
    const dates = new Map<string, Publication>();
    for (const raw of values) {
      if (typeof raw !== "string") continue;
      const publication = parsePublicationDate(raw);
      const key = publication.date?.toISOString() ?? publication.dateMonth;
      if (key) dates.set(key, publication);
    }
    if (dates.size) return dates.size === 1 ? dates.values().next().value : undefined;
  }
  return undefined;
}

async function fetchArticleDate(article: Article): Promise<Publication | undefined> {
  try {
    const html = await fetchHTML(article.link, 10_000, 1);
    return extractDateFromDetailPage(html, article.link);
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
  loadDate: DateLoader = fetchArticleDate,
): Promise<Article[]> {
  const undated = articles.filter(article => !article.date && !article.dateMonth).slice(0, MAX_ARTICLES);
  const dates = await processBatch(undated, CONCURRENCY, loadDate);
  const byLink = new Map(undated.map(({ link }, index) => [link, dates[index]]));
  return articles.map(article => {
    const publication = byLink.get(article.link);
    if (!publication) return article;
    return { ...article, ...(publication instanceof Date ? { date: publication } : publication) };
  });
}
