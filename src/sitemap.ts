import { createHash } from "node:crypto";
import { load } from "cheerio";
import { esc } from "./directory.js";

// Fingerprint public content, excluding check times, transient health notices,
// inline catalog data and control markup. A healthy poll alone changes no dates.
function fingerprint(html: string) {
  const $ = load(html);
  $("script, style, svg, [data-check-status], .warning, .visually-hidden, button, select").remove();
  const text = $("main").text().replace(/\s+/g, " ").trim();
  const links = $("main a[href]").toArray().map(el => $(el).attr("href"));
  const content = [$("title").text(), $('meta[name="description"]').attr("content"), text, links];
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

// Retain a compact per-URL signature in a standard XML comment. Only compare
// signatures and dates from the previous deployment, never copy its URLs.
export function renderSitemap(
  pages: Iterable<{ url: string; html: string }>,
  previous: string,
  today = new Date().toISOString().slice(0, 10),
) {
  const prior = new Map<string, { signature: string; date: string }>();
  if (previous) {
    const $ = load(previous, { xml: true });
    if ($("urlset > url").length === 0) throw new Error("Invalid sitemap baseline");
    for (const el of $("urlset > url").toArray()) {
      const date = $(el).children("lastmod").text();
      const signature = $(el).html()?.match(/<!--content:([a-f0-9]{64})-->/)?.[1];
      if (signature && /^\d{4}-\d{2}-\d{2}$/.test(date) && date <= today &&
          Number.isFinite(Date.parse(date)) && new Date(date).toISOString().startsWith(date)) {
        prior.set($(el).children("loc").text(), { signature, date });
      }
    }
  }
  const entries = Array.from(pages, ({ url, html }) => {
    const signature = fingerprint(html);
    const before = prior.get(url);
    const date = before?.signature === signature ? before.date : today;
    return `  <url><loc>${esc(url)}</loc><lastmod>${date}</lastmod><!--content:${signature}--></url>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</urlset>\n`;
}
