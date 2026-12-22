import { expect, test } from "bun:test";
import { load } from "cheerio";
import { latestPanel, newestBySource } from "./latest.js";
import type { Source } from "./directory.js";

function fixture(slug: string, type: Source["type"], date = "2026-12-18T12:00:00Z"): Source {
  const link = `https://example.org/${slug}`;
  return {
    slug, label: slug, title: slug, description: "", type,
    provider: "Publisher", language: "English", aliases: [], paused: false, rss: link + "/rss",
    address: link + "/rss", entries: [{ link, title: "A & B", date }],
  };
}

test("Latest skips paused, unavailable, duplicate and undated items and orders by publication", () => {
  const first = fixture("anthropic", "News");
  first.entries.push({ link: "https://example.org/new", title: "Update", date: "2026-12-19T12:00:00Z" });
  const same = { ...first, slug: "another" };
  const withoutDate = { ...first, entries: [{ title: "Unknown", link: "https://example.org/unknown", month: "2026-12" }] };
  const second = fixture("openai-com", "News");
  const result = newestBySource([second, first, same, withoutDate, { ...fixture("paused", "Blog"), paused: true },
    { ...fixture("missing", "Blog"), provider: "Generated" }]);
  expect(result.map(story => story.entry.link)).toEqual(["https://example.org/new", "https://example.org/openai-com"]);
  expect(latestPanel([withoutDate])).toBe("");
});

test("homepage defaults to all sources and retains technology and release filters", () => {
  const first = fixture("openclaw-releases", "Release", "2026-12-18T15:00:00Z");
  first.entries[0].excerpt = "New <model> & tools";
  const sources = [first, fixture("claude-code-releases", "Release"), fixture("openai-com", "News"), fixture("other", "News")];
  const $ = load(latestPanel(sources));
  expect($("#update-scope").val()).toBe("all");
  expect($('#update-scope option[value="tech"]').text()).toBe("AI & tech");
  expect($("#story-list li:not([hidden])")).toHaveLength(4);
  expect($("li[data-scopes~=tech]")).toHaveLength(2);
  expect($("li[data-scopes~=releases]")).toHaveLength(2);
  expect($("li[data-scopes~=all]")).toHaveLength(4);
  expect($("li[data-scopes~=articles]")).toHaveLength(2);
  expect($(".story-title").first().text()).toBe(first.entries[0].excerpt!);
  expect($(".story-title").first().attr("href")).toBe(first.entries[0].link);
  expect($(".story-meta a").first().attr("href")).toBe("sources/openclaw-releases/");
});

test("topic preview shows up to twelve entries with collection-relative publisher URLs", () => {
  const sources = Array.from({ length: 14 }, (_, i) => fixture("source-" + i, "Blog"));
  const $ = load(latestPanel(sources, "../../"));
  expect($("#story-list li:not([hidden])")).toHaveLength(12);
  expect($(".story-meta a").first().attr("href")).toBe("../../sources/source-0/");
  expect($("#update-scope")).toHaveLength(0);
});

test("the static timeline labels each visible UTC day once, independent of hidden entries", () => {
  const sources = [
    fixture("other", "News", "2026-12-19T23:59:58Z"),
    fixture("anthropic", "News", "2026-12-19T23:00:00Z"),
    fixture("claude-code-releases", "Release", "2026-12-19T16:00:00Z"),
    fixture("openai-com", "News", "2026-12-18T05:00:00Z"),
  ];
  const $ = load(latestPanel(sources));
  expect($("#story-list li[data-day-start] time").toArray().map(el => $(el).text())).toEqual(["Dec 19", "Dec 18"]);
  expect($("#story-list li[hidden][data-day-start]")).toHaveLength(0);
  expect($("#story-list li[data-day-start]").first().find(".story-meta a").attr("href")).toBe("sources/other/");
  expect($("#story-list li time[datetime]")).toHaveLength(4);
});
