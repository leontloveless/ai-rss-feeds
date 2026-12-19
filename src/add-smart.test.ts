import { afterEach, describe, expect, test } from "bun:test";
import {
  deriveConfigName,
  normalizeUrl,
  parseGitHubUrl,
  resolveRequest,
  shouldIncludePrereleases,
  validateFeedCandidate,
} from "./add-smart.js";
import { subscriptionFor } from "./subscription.js";
import type { FeedConfig } from "./types.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

describe("parseGitHubUrl", () => {
  test("accepts repository, releases, and changelog URLs", () => {
    expect(parseGitHubUrl("https://github.com/deepseek-ai/deepseek-harness")).toEqual({
      owner: "deepseek-ai",
      repo: "deepseek-harness",
    });
    expect(parseGitHubUrl("https://github.com/deepseek-ai/deepseek-harness/releases")).toEqual({
      owner: "deepseek-ai",
      repo: "deepseek-harness",
    });
    expect(parseGitHubUrl("https://github.com/deepseek-ai/deepseek-harness.git")).toEqual({
      owner: "deepseek-ai",
      repo: "deepseek-harness",
    });
  });

  test("rejects lookalike hosts and incomplete URLs", () => {
    expect(parseGitHubUrl("https://github.com.evil.example/owner/repo")).toBeNull();
    expect(parseGitHubUrl("https://example.com/github.com/owner/repo")).toBeNull();
    expect(parseGitHubUrl("https://github.com/owner")).toBeNull();
  });
});

describe("shouldIncludePrereleases", () => {
  test("includes prereleases when they are the only published releases", () => {
    expect(shouldIncludePrereleases([
      { draft: false, prerelease: true },
      { draft: false, prerelease: true },
    ])).toBe(true);
  });

  test("prefers stable releases when at least one exists", () => {
    expect(shouldIncludePrereleases([
      { draft: false, prerelease: true },
      { draft: false, prerelease: false },
    ])).toBe(false);
  });

  test("does not count drafts as published releases", () => {
    expect(shouldIncludePrereleases([{ draft: true, prerelease: true }])).toBe(false);
  });
});

test("normalizes URL variants without tracking parameters or fragment", () => {
  expect(normalizeUrl("https://example.com/blog/?utm_source=test#latest")).toBe(
    "https://example.com/blog"
  );
});

test("keeps distinct channel and playlist feed identities", () => {
  const feed = "https://www.youtube.com/feeds/videos.xml";
  expect(normalizeUrl(feed + "?channel_id=channel-a&utm_source=test#latest")).toBe(
    feed + "?channel_id=channel-a"
  );
  expect(normalizeUrl(feed + "?channel_id=channel-a")).not.toBe(
    normalizeUrl(feed + "?channel_id=channel-b")
  );
  expect(normalizeUrl(feed + "?playlist_id=playlist-a")).not.toBe(
    normalizeUrl(feed + "?playlist_id=playlist-b")
  );
  expect(normalizeUrl("https://example.com/feed?b=2&a=1")).toBe(
    normalizeUrl("https://example.com/feed?a=1&b=2")
  );
});

test("derives a stable hostname-based config name", () => {
  expect(deriveConfigName("https://www.example.com/blog")).toBe("example-com");
});

test("accepts a valid native feed when article pages block automated requests", async () => {
  const feedUrl = "https://example.com/news/rss.xml";
  const requestedUrls: string[] = [];

  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = input.toString();
    requestedUrls.push(url);

    if (url === feedUrl) {
      return new Response(`<?xml version="1.0" encoding="UTF-8" ?>
        <rss version="2.0">
          <channel>
            <title>Example News</title>
            <description>Example updates</description>
            <link>https://example.com/news/</link>
            <item>
              <title>Blocked article one</title>
              <link>https://example.com/news/blocked-article-1</link>
            </item>
            <item>
              <title>Blocked article two</title>
              <link>https://example.com/news/blocked-article-2</link>
            </item>
            <item>
              <title>Blocked article three</title>
              <link>https://example.com/news/blocked-article-3</link>
            </item>
          </channel>
        </rss>`, {
        status: 200,
        headers: { "content-type": "application/rss+xml" },
      });
    }

    return new Response("blocked", { status: 403 });
  }) as typeof fetch;

  await expect(validateFeedCandidate(feedUrl)).resolves.toMatchObject({
    url: feedUrl,
    title: "Example News",
    description: "Example updates",
    mediaType: "application/rss+xml",
  });
  expect(requestedUrls).toEqual([feedUrl]);
});

test("identifies Atom from the document when the server returns generic XML", async () => {
  const feedUrl = "https://example.com/feed.xml";
  globalThis.fetch = (async (_input: string | URL | Request) => new Response(`<?xml version="1.0"?>
    <feed xmlns="http://www.w3.org/2005/Atom">
      <title>Example feed</title>
      <entry><title>Example article</title><link href="https://example.com/article"/></entry>
    </feed>`, { headers: { "Content-Type": "application/xml" } })) as typeof fetch;

  await expect(validateFeedCandidate(feedUrl)).resolves.toMatchObject({
    url: feedUrl,
    mediaType: "application/atom+xml",
  });
});

test("rejects a native feed when its certificate cannot be verified", async () => {
  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    throw new Error("UNABLE_TO_VERIFY_LEAF_SIGNATURE");
  }) as unknown as typeof fetch;

  await expect(validateFeedCandidate("https://example.com/feed")).resolves.toBeNull();
  expect(calls).toBe(1);
});

const page = "https://example.com/tag/ai";
const feedUrl = "https://example.com/dedicated.xml";
const existing: FeedConfig = {
  name: "example",
  url: "https://example.com/original",
  feed: { title: "Example", description: "", language: "en" },
  parserMode: "external",
  rssExtraction: { feedUrl },
  createdAt: "2026-01-01T00:00:00Z",
};

function rss(home: string) {
  return `<rss version="2.0"><channel><title>AI</title><link>${home}</link>
    <item><title>Article</title><link>https://example.com/article</link></item>
  </channel></rss>`;
}

function advertise(...links: string[]) {
  return links.map(link => `<link rel="alternate" type="application/rss+xml" href="${link}">`).join("");
}

function fixture(pages: Record<string, string>) {
  const calls: string[] = [];
  globalThis.fetch = (async input => {
    const url = String(input);
    calls.push(url);
    return url in pages ? new Response(pages[url]) : new Response("", { status: 404 });
  }) as typeof fetch;
  return calls;
}

test("a declared section feed takes precedence over guessed feeds and honors relative links", async () => {
  const calls = fixture({
    [page]: advertise("/dedicated.xml"),
    [feedUrl]: rss(page + "/"),
    [page + "/feed"]: rss(page),
    "https://example.com/feed": rss("https://example.com/"),
  });
  expect(await resolveRequest(page, [])).toMatchObject({ kind: "new_native", feed: { url: feedUrl, home: page } });
  expect(calls).toEqual([page, feedUrl]);
});

test("a site-wide link cannot override section discovery or become a fallback", async () => {
  const pages = { [page]: advertise("/feed"), "https://example.com/feed": rss("https://example.com/") };
  fixture(pages);
  expect((await resolveRequest(page, [])).kind).toBe("agentic_fallback");
  fixture({ ...pages, [page + "/rss"]: rss(page) });
  expect(await resolveRequest(page, [])).toMatchObject({ kind: "new_native", feed: { url: page + "/rss" } });
});

test("ambiguous feed choices and mismatched publishers are kept out of automatic publication", async () => {
  fixture({
    [page]: advertise(feedUrl, "/another.xml"),
    [feedUrl]: rss(page),
    "https://example.com/another.xml": rss(page),
    [page + "/rss"]: rss(page),
  });
  expect((await resolveRequest(page, [])).kind).toBe("agentic_fallback");
  fixture({ [page]: advertise("https://elsewhere.example/feed"), "https://elsewhere.example/feed": rss("https://elsewhere.example/") });
  expect((await resolveRequest(page, [])).kind).toBe("agentic_fallback");
});

test("another entry point to a registered upstream preserves both active and paused subscriptions", async () => {
  const tracked = feedUrl + "?utm_source=directory";
  fixture({ [page]: advertise(tracked), [tracked]: rss(page) });
  for (const subscriptionPaused of [false, true]) {
    expect(await resolveRequest(page, [{ ...existing, subscriptionPaused }])).toMatchObject({
      kind: "existing", existing: { feedUrl, config: { subscriptionPaused } },
    });
  }
});

test("XML input uses the RSS homepage and never presents a feed as its own site", async () => {
  const calls = fixture({ [feedUrl]: rss(page) });
  expect(await resolveRequest(feedUrl, [])).toMatchObject({ kind: "new_native", feed: { url: feedUrl, home: page } });
  expect(calls).toEqual([feedUrl]);
  expect(subscriptionFor({ ...existing, url: feedUrl }).sourceUrl).toBeUndefined();
});

test("Atom uses the alternate homepage and rejects a mismatched channel", async () => {
  const atomUrl = "https://www.youtube.com/feeds/videos.xml?channel_id=UCabc";
  const home = "https://www.youtube.com/channel/UCabc";
  const atom = `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:yt="http://www.youtube.com/xml/schemas/2015">
    <link rel="self" href="${atomUrl}"/><link rel="alternate" href="${home}"/>
    <yt:channelId>abc</yt:channelId>
    <entry><title>Example</title><link href="https://www.youtube.com/watch?v=abc"/></entry>
  </feed>`;
  fixture({ [atomUrl]: atom });
  expect(await resolveRequest(atomUrl, [])).toMatchObject({ kind: "new_native", feed: { home } });
  fixture({ [atomUrl]: atom.replace(">abc<", ">wrong<") });
  expect(await validateFeedCandidate(atomUrl)).toBeNull();
});

test("old source and subscription addresses reuse migrated feeds without discovery", async () => {
  const calls = fixture({});
  for (const [name, urls] of [
    ["monzo-blog", ["https://monzo.com/feed.xml", "https://share.google/DVO0e53D9NBLGntfT"]],
    ["windsurf", ["https://windsurf.com/feed.xml", "https://windsurf.com/blog/"]],
  ] as const) {
    for (const url of urls) {
      expect(await resolveRequest(url, [{ ...existing, name }])).toMatchObject({
        kind: "existing", existing: { config: { name } },
      });
    }
  }
  expect(calls).toEqual([]);
});

test("canonical RSS self links deduplicate aliases but a different feed for an existing source needs review", async () => {
  const alias = "https://example.com/alias.xml";
  fixture({ [alias]: rss(existing.url).replace("<item>", `<atom:link rel="self" href="${feedUrl}"/><item>`) });
  expect(await resolveRequest(alias, [existing])).toMatchObject({ kind: "existing", existing: { feedUrl } });
  fixture({ [alias]: rss(existing.url) });
  expect((await resolveRequest(alias, [existing])).kind).toBe("agentic_fallback");
});

test("a mismatched section is not accepted even when the guessed URL looks right", async () => {
  for (const home of ["https://example.com/tag/wrong", "https://example.com/"]) {
    fixture({ [page]: "<html></html>", [page + "/feed"]: rss(home) });
    expect((await resolveRequest(page, [])).kind).toBe("agentic_fallback");
  }
});

test("a GitHub Atom URL is a direct feed request, not a release request", async () => {
  const atomUrl = "https://github.com/example/repo/commits/main.atom";
  fixture({ [atomUrl]: `<feed xmlns="http://www.w3.org/2005/Atom">
    <link rel="self" href="${atomUrl}"/>
    <entry><title>Commit</title><link href="https://github.com/example/repo/commit/abc"/></entry>
  </feed>` });
  expect(await resolveRequest(atomUrl, [])).toMatchObject({
    kind: "new_native", feed: { mediaType: "application/atom+xml", url: atomUrl, home: undefined },
  });
});

test("local and raw hosted URLs both resolve to the generated subscription", async () => {
  const generated: FeedConfig = {
    ...existing, parserMode: "rss", rssExtraction: { feedUrl },
  };
  const calls = fixture({});
  for (const url of [subscriptionFor(generated).href, "https://rss.funsites.app/feeds/example.xml"]) {
    expect(await resolveRequest(url, [generated])).toMatchObject({ kind: "existing", existing: { kind: "generated" } });
  }
  expect(calls).toEqual([]);
});

test("old native feeds need review even when the XML is still valid", async () => {
  const stale = rss(page).replace("<item>", "<item><pubDate>Tue, 25 Jun 2019 08:30:00 GMT</pubDate>");
  fixture({ [feedUrl]: stale });
  expect((await resolveRequest(feedUrl, [])).kind).toBe("agentic_fallback");
});
