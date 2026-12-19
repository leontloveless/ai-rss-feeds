import { expect, test } from "bun:test";
import { readFeedConfig } from "./feed-config.js";
import { parseArticles } from "./parser.js";
import { prepareFeed } from "./prepare-feed.js";

// Minimal reproductions of the publishers’ different link and article nesting.
test("Cursor includes featured cards and directory rows once, excluding non-blog sections", async () => {
  const html = `
    <article><a href="/blog/featured"><p class="text-theme-text">Featured post</p>
      <p class="text-theme-text-sec">From the team</p><time>Aug 14, 2026</time></a></article>
    <a class="blog-directory__row" href="/blog/news"><article>
      <div><time>Nov 13, 2026</time></div><div><p class="text-theme-text">Latest post</p></div>
    </article></a>
    <a href="/blog/featured"><article><p class="text-theme-text">Featured post</p></article></a>
    <article><a href="https://cursor.com/blog/customer"><p class="text-theme-text">Customer story</p></a></article>
    <article><a href="/changelog/chat"><p class="text-theme-text">Release</p></a></article>
    <article><a href="https://youtu.be/video"><p class="text-theme-text">Video</p></a></article>
    <a href="https://other.example/blog/news"><article><p class="text-theme-text">Press</p></article></a>
    <a href="/blog/topic/news"><p class="text-theme-text">News</p></a>`;
  const articles = await parseArticles(html, readFeedConfig("configs/cursor-blog.json"));
  expect(articles.map(({ link }) => link)).toEqual([
    "https://cursor.com/blog/featured",
    "https://cursor.com/blog/news",
    "https://cursor.com/blog/customer",
  ]);
  expect(articles[0].description).toBe("From the team");
  expect(articles[1]).toMatchObject({ title: "Latest post", date: new Date("2026-11-13") });
});

test("a changed Cursor wrapper fails extraction before a partial set can replace the live feed", async () => {
  const source = `
    <article><a href="/blog/one"><time>Aug 14, 2026</time><p class="text-theme-text">One</p></a></article>
    <a href="/blog/two"><section><time>Nov 13, 2026</time><p class="text-theme-text">Two</p></section></a>`;
  const config = readFeedConfig("configs/cursor-blog.json");
  const result = await prepareFeed(config, { source, checkLink: async () => true });
  expect(result).toMatchObject({ stage: "extract", reason: "Extraction missed 1/2 required article links" });
  await expect(parseArticles(source.replaceAll("time>", "span>"), config))
    .rejects.toThrow("selectors.requiredLinks matched no article links");
});

test("Meta includes the featured story without a Read label and ignores image links", async () => {
  const html = `
    <div>
      <a href="https://ai.meta.com/blog/lead/"><div>FEATURED</div><div><img></div></a>
      <div><div>Research</div><div><a href="https://ai.meta.com/blog/lead/">Lead story</a></div>
        <div></div><div>July 9, 2026</div></div>
    </div>
    <div>
      <a href="https://ai.meta.com/blog/next/" aria-label="Read Next"><img></a>
      <div><div>Open Source</div><div><a href="https://ai.meta.com/blog/next/" aria-label="Read Next">Next</a></div>
        <div>Jul 27, 2026</div></div>
    </div>`;
  const articles = await parseArticles(html, readFeedConfig("configs/meta-ai.json"));
  expect(articles).toEqual([
    { title: "Lead story", link: "https://ai.meta.com/blog/lead/", date: new Date("2026-07-09") },
    { title: "Next", link: "https://ai.meta.com/blog/next/", date: new Date("2026-07-27") },
  ]);
  await expect(parseArticles(html.replace("Lead story", ""), readFeedConfig("configs/meta-ai.json")))
    .rejects.toThrow("Extraction missed 1/2 required article links");
});
