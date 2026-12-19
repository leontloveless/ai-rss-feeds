import { expect, test } from "bun:test";
import { checkUpstream, parseFeedConfig } from "./feed-config.js";

const fields = {
  name: "example",
  url: "https://example.com/",
  feed: { title: "Example", description: "Posts", language: "en" },
  createdAt: "2026-01-01T00:00:00Z",
};

test("legacy CSS configs can omit the mode and leave optional selectors unset", () => {
  const config = {
    ...fields,
    selectors: { articleList: "article", title: "h2", date: null, link: { source: "attr:href" } },
  };
  expect(parseFeedConfig(config, "example.json")).toEqual(config);
});

test("native feeds require an upstream URL and can omit selectors", () => {
  const config = { ...fields, parserMode: "external" as const, rssExtraction: { feedUrl: "https://example.com/rss" } };
  expect(parseFeedConfig(config, "example.json")).toEqual(config);
  expect(() => parseFeedConfig({ ...config, rssExtraction: { feedUrl: "not a URL" } }, "example.json"))
    .toThrow("Invalid config (example.json): rssExtraction.feedUrl must be an absolute HTTP(S) URL");
});

test("the chosen parser mode determines which fields are required", () => {
  expect(() => parseFeedConfig({ ...fields, parserMode: "rss" }, "example.json"))
    .toThrow("Invalid config (example.json): rssExtraction must be an object");
  expect(() => parseFeedConfig({ ...fields, parserMode: "json" }, "model response"))
    .toThrow("Invalid config (model response): jsonExtraction must be an object");
});

test("a native feed cannot duplicate a mirrored upstream after URL normalization", () => {
  const upstreams = new Map<string, string>();
  const url = "https://example.com/feed?channel_id=a";
  checkUpstream({ ...fields, parserMode: "rss", rssExtraction: { feedUrl: url } }, upstreams);
  const native = { ...fields, name: "other", parserMode: "external" as const };
  expect(() => checkUpstream({ ...native, rssExtraction: { feedUrl: url + "&utm_source=test" } }, upstreams))
    .toThrow("already registered by example");
  checkUpstream({ ...native, rssExtraction: { feedUrl: "https://example.com/feed?channel_id=b" } }, upstreams);
});
