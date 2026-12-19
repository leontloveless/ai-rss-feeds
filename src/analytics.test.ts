import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const code = readFileSync(new URL("../site/analytics.js", import.meta.url), "utf8");

function loadAnalytics({ origin = "https://rss.funsites.app", referrer = "", dnt = "0", gpc = false } = {}) {
  let click = (_event: unknown) => {};
  const events: unknown[][] = [];
  const window = {
    dataLayer: { push: (args: ArrayLike<unknown>) => events.push(Array.from(args)) },
    trackFeedEvent: undefined as ((name: string) => void) | undefined,
  };
  const document = {
    referrer,
    querySelector: () => ({}),
    addEventListener: (_name: string, handler: typeof click) => { click = handler; },
    createElement: () => ({}),
    head: { append() {} },
  };
  runInNewContext(code, {
    location: { origin, pathname: "/topics/finance/", search: "?q=secret", hash: "#secret" },
    navigator: { doNotTrack: dnt, globalPrivacyControl: gpc }, document, window, URL,
  });
  const follow = (match: string) => click({ target: { closest: () => ({
    matches: (value: string) => value === match, hasAttribute: (value: string) => value === match,
    dataset: { event: match },
  }) } });
  return { events, follow, send: window.trackFeedEvent };
}

test("privacy preferences and previews prevent analytics initialization", () => {
  for (const options of [{ gpc: true }, { dnt: "1" }, { origin: "http://localhost" }]) {
    expect(loadAnalytics(options).events).toHaveLength(0);
  }
});

test("one config, bounded events, and a named channel without raw referrer or query", () => {
  const { events, follow, send } = loadAnalytics({ referrer: "https://chatgpt.com/c/secret?query=secret" });
  follow(".rss-link");
  follow("download");
  follow("feed_request");
  follow("secret");
  send?.("feed_copy");
  send?.("search_no_results");
  expect(events.filter(event => event[0] === "config")).toHaveLength(1);
  expect(events[1][2]).toMatchObject({
    page_location: "https://rss.funsites.app/topics/finance/",
    page_referrer: "", campaign_source: "chatgpt", campaign_medium: "referral",
  });
  expect(events.slice(2).map(event => event[1])).toEqual([
    "topic_view", "feed_open", "opml_download", "feed_request", "feed_copy", "search_no_results",
  ]);
  expect(JSON.stringify(events)).not.toContain("secret");
  const unlisted = loadAnalytics({ referrer: "https://other.example/private" });
  expect(unlisted.events[1][2]).not.toHaveProperty("campaign_source");
  expect(JSON.stringify(unlisted.events)).not.toContain("other.example");
});
