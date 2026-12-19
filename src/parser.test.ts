import { expect, test } from "bun:test";
import { parseArticles, parsePublicationDate } from "./parser.js";

const config = {
  name: "example",
  url: "https://example.com/",
  feed: { title: "Example", description: "Posts", language: "en" },
  selectors: { articleList: "article", title: "h2", link: { source: "attr:href" as const } },
  createdAt: "2026-01-01T00:00:00.000Z",
};

const firstPost = '<article><h2>First</h2><a href="/first">Read</a></article>';
const secondPost = '<article><h2>Second</h2><a href="/second">Read</a></article>';

test("calendar labels keep their precision while timestamp offsets remain intact", () => {
  for (const month of ["December 2026", "Dec. 2026", "2026 December", "2026-12", "12/2026"]) {
    expect(parsePublicationDate(month)).toEqual({ dateMonth: "2026-12" });
  }
  expect(parsePublicationDate("Nov 13, 2026").date?.toISOString()).toBe("2026-11-13T00:00:00.000Z");
  expect(parsePublicationDate("2026-11-13T02:00:00+08:00").date?.toISOString()).toBe("2026-11-12T18:00:00.000Z");
});

test("a CSS entry selector preserves the last remaining article", async () => {
  const [first] = await parseArticles(firstPost + secondPost, config);
  expect(first).toMatchObject({ title: "First", link: "https://example.com/first" });
  expect(await parseArticles(firstPost, config)).toEqual([first]);
});

test("a CSS container selector extracts items from every matching container", async () => {
  const thirdPost = '<article><h2>Third</h2><a href="/third">Read</a></article>';
  const articles = await parseArticles(
    `<section>${firstPost}${secondPost}</section><section>${thirdPost}</section>`,
    { ...config, selectors: { ...config.selectors, articleList: "section", articleItem: "article" } },
  );
  expect(articles.map(({ link }) => link)).toEqual([
    "https://example.com/first",
    "https://example.com/second",
    "https://example.com/third",
  ]);
});
