import { expect, test } from "bun:test";
import { extractDateFromDetailPage } from "./date-enricher.js";

const page = "https://example.com/story";
const related = '<aside><time datetime="2026-11-02">November 2</time></aside>';
const timestamp = "2026-12-21T23:30:00-05:00";
const date = new Date(timestamp);

test("reads article meta independently of attribute order and preserves the time zone", () => {
  const html = `<head><meta content="${timestamp}" property="article:published_time"></head>${related}`;
  expect(extractDateFromDetailPage(html, page)).toEqual({ date });
});

test("uses the current JSON-LD article and its published date", () => {
  const html = `<script type="application/ld+json">{
    "@graph": [
      {"@type": "WebPage", "datePublished": "2026-11-01"},
      {"@type": "Article", "url": "/other", "datePublished": "2026-11-02"},
      {"@type": ["Thing", "NewsArticle"], "mainEntityOfPage": {"@id": "${page}#webpage"},
       "datePublished": "${timestamp}", "dateModified": "2026-12-24"}
    ]
  }</script>${related}`;
  expect(extractDateFromDetailPage(html, page)).toEqual({ date });
});

test("leaves an undated article alone when only recommendations, modifications and unrelated entities have dates", () => {
  const html = `<article><h1>Undated</h1>${related}
    <time itemprop="dateModified" datetime="2026-12-24">Updated</time>
    <article><time itemprop="datePublished" datetime="2026-11-05">Related post</time></article>
  </article>
  <script type="application/ld+json">[
    {"@type": "Article", "url": "/other", "datePublished": "2026-11-02"},
    {"@type": "Article", "url": "${page}", "dateModified": "2026-12-24"}
  ]</script>`;
  expect(extractDateFromDetailPage(html, page)).toBeUndefined();
});

test("accepts a marked calendar month and never expands it to the first day", () => {
  const html = `<article>${related}<time itemprop="datePublished" datetime="2026-12">December 2026</time></article>`;
  expect(extractDateFromDetailPage(html, page)).toEqual({ dateMonth: "2026-12" });
});

test("accepts a sole article metadata object and rejects ambiguous unlinked articles", () => {
  const article = '{"@type":"BlogPosting","datePublished":"2026-12-21"}';
  const script = (json: string) => `<script type="application/ld+json">${json}</script>`;
  expect(extractDateFromDetailPage(script(article), page)).toEqual({ date: new Date("2026-12-21") });
  expect(extractDateFromDetailPage(script(`[${article},${article}]`), page)).toBeUndefined();
});

test("leaves conflicting publication metadata unresolved", () => {
  const html = `<head>
    <meta property="article:published_time" content="2026-12-21">
    <meta property="article:published_time" content="2026-12-22">
  </head><article><time itemprop="datePublished" datetime="2026-12-20"></time></article>`;
  expect(extractDateFromDetailPage(html, page)).toBeUndefined();
});
