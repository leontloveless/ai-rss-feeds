import { expect, test } from "bun:test";
import { load } from "cheerio";
import { makeOpml, type OpmlItem } from "../site/export.js";

const feed = "https://example.org/atom.xml?channel=research&lang=ja";
const item: OpmlItem = { title: "Research", feed };

test("OPML 2.0 preserves Unicode, XML-sensitive titles, and distinct feed and publisher URLs", () => {
  const title = "開発者向け 📰 & <Research>";
  const name = "O'Reilly & \"工具\" <outline/> 🧑‍💻";
  const source = "https://example.org/news?q=dev&lang=ja#latest";
  const text = makeOpml([{ title: name, feed, source }], title);
  const $ = load(text, { xml: true });
  expect(text.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
  expect($("opml").attr("version")).toBe("2.0");
  expect($("opml > head > title").text()).toBe(title);
  expect($("outline")).toHaveLength(1);
  expect($("opml > body > outline").attr()).toEqual({
    text: name, title: name, type: "rss", xmlUrl: feed, htmlUrl: source,
  });
  expect(text).toContain("channel=research&amp;lang=ja");
});

test("exports retain the first subscription and order, preserving different channel queries", () => {
  const other = "https://example.org/atom.xml?channel=tools&lang=ja";
  const text = makeOpml([
    item,
    { title: "Alias", feed: feed.replace("example.org", "EXAMPLE.ORG:443") + "#latest" },
    { title: "Tools", feed: other },
  ]);
  const $ = load(text, { xml: true });
  expect($("head > title").text()).toBe("AI RSS Feeds");
  expect($("body > outline").toArray().map(row => [$(row).attr("text"), $(row).attr("xmlUrl")]))
    .toEqual([["Research", feed], ["Tools", other]]);
  expect($("[htmlUrl]")).toHaveLength(0);
});

test("XML-incompatible characters cannot invalidate the document", () => {
  const text = makeOpml([{ ...item, title: "A\0B\uD800C\nD" }]);
  expect(load(text, { xml: true })("outline").attr("text")).toBe("A�B�C\nD");
});

test("empty exports, blank labels, and unsafe URLs fail before a partial download", () => {
  expect(() => makeOpml([])).toThrow(RangeError);
  expect(() => makeOpml([{ ...item, title: "  " }])).toThrow(TypeError);
  for (const url of ["", "/rss", "//example.org", "https://", "https:/bad", "https://bad host",
    "https://user:pass@example.org/rss", "javascript:void(0)", "file:///feed.xml", "data:text/xml,test"]) {
    expect(() => makeOpml([item, { ...item, feed: url }])).toThrow();
    expect(() => makeOpml([{ ...item, source: url }])).toThrow();
  }
});
