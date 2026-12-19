import { expect, test } from "bun:test";
import { load } from "cheerio";
import { renderSitemap } from "./sitemap.js";

const first = "2026-12-13";
const later = "2026-12-19";
const source = { url: "https://example.org/a/", html: '<main>News <a href="/rss">RSS</a><p data-check-status>Monday</p></main>' };
const topic = { url: "https://example.org/topic/", html: "<main>All stories</main>" };
const baseline = renderSitemap([source, topic], "", first);

test("a poll or a style change preserves lastmod, while a new link, title or entry advances only its own page", () => {
  const check = (html: string) => {
    const xml = renderSitemap([topic, { ...source, html }], baseline, later);
    const $ = load(xml, { xml: true });
    return $("lastmod").toArray().map(el => $(el).text());
  };
  expect(check(source.html.replace("Monday", "Tuesday"))).toEqual([first, first]);
  expect(check(source.html.replace("<main>", '<main class="new">'))).toEqual([first, first]);
  expect(check(source.html.replace("/rss", "/atom"))).toEqual([first, later]);
  expect(check("<title>New</title>" + source.html)).toEqual([first, later]);
  expect(check(source.html.replace("News", "Posts"))).toEqual([first, later]);
});

test("builds use only current canonical URLs and never inherit unrelated or future dates", () => {
  const xml = renderSitemap([{ ...topic, url: source.url }], baseline, later);
  expect(xml).not.toContain(topic.url);
  expect(xml).toContain(`<lastmod>${later}</lastmod>`);
  expect(renderSitemap([source], baseline.replace(first, "2099-01-01"), later)).toContain(later);
  expect(renderSitemap([source], '<urlset><url><loc>https://example.org/a/</loc></url></urlset>', later)).toContain(later);
  expect(() => renderSitemap([source], "<html>Oops</html>")).toThrow("Invalid sitemap baseline");
});
