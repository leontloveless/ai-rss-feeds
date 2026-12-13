import type { FeedConfig } from "./types.js";

export function rawFeedUrl(name: string): string {
  return `https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/${name}.xml`;
}

export function normalizeUrl(raw: string): string {
  try {
    const url = new URL(raw);
    url.hash = "";
    // Query parameters can identify a feed (YouTube channels and playlists).
    // Remove tracking parameters while preserving source identity.
    for (const key of [...url.searchParams.keys()]) {
      if (/^utm_/i.test(key) || ["fbclid", "gclid"].includes(key)) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();
    url.pathname = url.pathname.replace(/\/+$/, "") || "/";
    return url.href.replace(/\/$/, "");
  } catch {
    return raw.replace(/\/+$/, "");
  }
}

export function subscriptionFor(config: FeedConfig, siteLink?: string) {
  if (config.parserMode !== "external") {
    return { href: siteLink ?? rawFeedUrl(config.name), sourceUrl: config.url, paused: false };
  }
  const href = config.rssExtraction.feedUrl;
  const paused = config.subscriptionPaused === true;
  const sourceUrl = paused && normalizeUrl(config.url) === normalizeUrl(href) ? undefined : config.url;
  return { href, sourceUrl, paused };
}
