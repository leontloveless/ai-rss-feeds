import { enrichDates } from "./date-enricher.js";
import { fetchGitHubAPI, fetchHTML } from "./fetcher.js";
import { renderRSS, selectFeedItems } from "./generator.js";
import { parseArticles, validateSelectorSyntax } from "./parser.js";
import type { Article, FeedConfig, Snapshot } from "./types.js";
import { validatePublication, validateQuick } from "./validator.js";
import RSSParser from "rss-parser";

export async function loadFeedSource(config: FeedConfig): Promise<string> {
  if (config.parserMode === "github-releases") {
    const { owner, repo, limit } = config.githubReleasesExtraction;
    return fetchGitHubAPI(owner, repo, limit);
  }
  return fetchHTML(config.parserMode === "rss" || config.parserMode === "external"
    ? config.rssExtraction.feedUrl : config.url);
}

interface PreparationOptions {
  source?: string;
  publishedXml?: string;
  baseline?: Snapshot | null;
  checkLink?: (url: string) => Promise<boolean>;
  loadDate?: (article: Article) => Promise<Date | undefined>;
}

type Preparation =
  | { xml: string; articles: Article[]; publishedCount: number; warnings: string[] }
  | { stage: "extract" | "verify"; reason: string; articles: Article[] };

export async function prepareFeed(config: FeedConfig, options: PreparationOptions = {}): Promise<Preparation> {
  if (config.parserMode === "external") throw new Error("Native RSS is checked directly");
  const source = options.source ?? await loadFeedSource(config);
  let articles: Article[];
  try {
    const errors = validateSelectorSyntax(config);
    if (errors.length) return { stage: "extract", reason: errors.join("; "), articles: [] };
    articles = await parseArticles(source, config);
  } catch (error) {
    return { stage: "extract", reason: (error as Error).message, articles: [] };
  }

  const extracted = validateQuick(articles);
  if (!extracted.valid) return { stage: "extract", reason: extracted.errors.join("; "), articles };

  if (config.parserMode !== "rss" && config.parserMode !== "github-releases") {
    articles = await enrichDates(articles, options.loadDate);
  }
  try {
    const issued = new Map<string, string>();
    if (options.publishedXml !== undefined) {
      const previous = await new RSSParser().parseString(options.publishedXml);
      const dates = new Map<string, Date>();
      // Older versions substituted the config creation instant at RSS second precision.
      const placeholder = new Date(config.createdAt).toUTCString();
      for (const { link, guid, isoDate } of previous.items) {
        if (link && guid) issued.set(link, guid);
        if (!link || !isoDate) continue;
        const date = new Date(isoDate);
        if (Number.isFinite(date.getTime()) && date.toUTCString() !== placeholder) dates.set(link, date);
      }
      // A detail page can fail or move beyond the lookup limit on the next refresh.
      // Keep explicit month-only labels instead of reviving a synthetic first of the month.
      for (const article of articles) {
        if (!article.date && !article.dateMonth) article.date = dates.get(article.link);
      }
    }
    const published = selectFeedItems(articles);
    const xml = renderRSS(published, config, issued);
    const verified = await validatePublication(articles, published, xml, options.baseline ?? null, options.checkLink);
    if (!verified.valid) return { stage: "verify", reason: verified.errors.join("; "), articles };
    return { xml, articles, publishedCount: published.length, warnings: [...extracted.warnings, ...verified.warnings] };
  } catch (error) {
    return { stage: "verify", reason: (error as Error).message, articles };
  }
}
