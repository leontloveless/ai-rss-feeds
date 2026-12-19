import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { load } from "cheerio";
import { readFeedConfig } from "./feed-config.js";
import { generateTable } from "./update-readme.js";
import { makeOpml } from "../site/export.js";

test("the directory exposes available RSS and Atom feeds and hides paused subscriptions", async () => {
  const repository = join(import.meta.dir, "..");
  const fixture = mkdtempSync(join(tmpdir(), "directory-test-"));
  try {
    for (const path of ["configs", "feeds", "cache", "site", "src"]) {
      cpSync(join(repository, path), join(fixture, path), { recursive: true });
    }
    symlinkSync(join(repository, "node_modules"), join(fixture, "node_modules"));
    const configPath = join(fixture, "configs/openai-com.json");
    const config = readFeedConfig(configPath);
    if (config.parserMode !== "external") throw new Error("Expected a native fixture");
    const paused = { ...config, url: config.rssExtraction.feedUrl, subscriptionPaused: true };
    writeFileSync(configPath, JSON.stringify(paused));
    const run = Bun.spawnSync([process.execPath, "src/build-site.ts"], {
      cwd: fixture,
      env: { ...process.env, SITE_URL: "https://rss.funsites.app", PREVIOUS_SITEMAP: "" },
      stdout: "pipe", stderr: "pipe",
    });
    if (run.exitCode !== 0) throw new Error(run.stderr.toString());

    const site = join(fixture, "dist/site");
    const source = load(readFileSync(join(site, "sources/openai-com/index.html"), "utf8"));
    const opml = load(readFileSync(join(site, "feeds.opml"), "utf8"), { xml: true });
    const readme = generateTable([{ name: paused.name, config: paused, itemCount: 0 }]);
    expect(source(".warning").text()).toContain("Subscriptions paused");
    expect(source(".source-links a, .source-links button, link[rel='alternate'], #entries-title")).toHaveLength(0);
    expect(opml(`outline[xmlUrl="${paused.url}"]`)).toHaveLength(0);
    expect(readme).toContain("Subscriptions paused");
    expect(readme).not.toContain(paused.url);
    expect(opml('outline[xmlUrl="https://rss.funsites.app/feeds/groq-news.xml"]')).toHaveLength(1);
    for (const [slug, mediaType] of [
      ["github-blog", "application/rss+xml"],
      ["youtube-com", "application/atom+xml"],
      ["groq-news", "application/rss+xml"],
    ]) {
      const page = load(readFileSync(join(site, "sources", slug, "index.html"), "utf8"));
      const alternate = page(`head link[rel="alternate"][type="${mediaType}"]`);
      expect(alternate).toHaveLength(1);
      expect(alternate.attr("href")).toBe(page(".rss-link").attr("href"));
    }
    const home = load(readFileSync(join(site, "index.html"), "utf8"));
    const catalog = JSON.parse(home("#catalog").text());
    expect(catalog).not.toHaveProperty(paused.name);
    expect(catalog).not.toHaveProperty("paulgraham");
    expect(home(".filter-list").text()).not.toContain("Native RSS");
    expect(home("#select-mode").attr("aria-pressed")).toBe("false");
    expect(home(".pick:not([hidden])")).toHaveLength(0);
    expect(home(".facets[open]")).toHaveLength(0);
    expect(home(".feed-row .source-mark")).toHaveLength(home(".feed-row").length);
    expect(home(".feed-row[data-slug='openai-com'] [data-copy]")).toHaveLength(0);
    for (const el of home(".source-mark img").toArray()) {
      const image = home(el).attr("src")!;
      expect(image.startsWith("assets/marks/")).toBe(true);
      expect(readFileSync(join(site, image)).length).toBeGreaterThan(0);
    }
    for (const el of home(".feed-row[data-feed]").toArray()) {
      const row = home(el);
      const slug = row.attr("data-slug")!;
      const name = row.find(".feed-title").text();
      expect(name).toBe(catalog[slug].label);
      expect(row.find(".feed-info").attr("href")).toBe(`sources/${slug}/`);
      expect(row.find(".copy-button").attr("aria-label")).toEndWith(` for ${name}`);
      expect(row.find(".copy-button").attr("data-address")).toBe(row.attr("data-feed"));
      expect(row.find(".rss-link").attr("aria-label")).toMatch(/^Open (RSS|Atom) for /);
    }
    expect(home(".feed-row .pick input")).toHaveLength(opml("outline").length);
    const { filterDirectory } = await import(join(site, "search.js"));
    const rows = home(".feed-row").toArray().map(el => ({ dataset: home(el).data() }));
    const releases = filterDirectory(rows, "", { type: "Release" });
    expect(releases.length).toBeGreaterThan(1);
    const selected = filterDirectory(rows, "Claude Code RSS", { type: "Release" });
    expect(selected).toHaveLength(1);
    expect(catalog[selected[0].dataset.slug].label).toBe("Claude Code");
    const result = load(makeOpml([catalog[selected[0].dataset.slug]]), { xml: true });
    expect(result("outline").attr("title")).toBe("anthropics/claude-code");
    expect(result("outline").attr("xmlUrl")).toBe("https://rss.funsites.app/feeds/claude-code-releases.xml");
    expect(filterDirectory(rows, "K8s", { provider: "Publisher" })).toHaveLength(0);
    expect(filterDirectory(rows, "", { topic: "ai-research", provider: "GitHub" })).toHaveLength(0);
    expect(filterDirectory(rows, "OffMedian", { language: "Chinese" })).toHaveLength(1);
    expect(filterDirectory(rows, "OffMedian", { language: "English" })).toHaveLength(1);
    for (const [slug, item] of Object.entries(catalog) as [string, {feed:string}][]) {
      const hits = filterDirectory(rows, item.feed);
      expect(hits.map((row: {dataset: {slug: string}}) => row.dataset.slug)).toEqual([slug]);
    }
    const map = load(readFileSync(join(site, "sitemap.xml"), "utf8"), { xml: true });
    const urls = map("loc").toArray().map(el => map(el).text());
    expect(map("url > lastmod").length).toBe(urls.length);
    expect(urls).not.toContain("https://rss.funsites.app/sources/openai-com/");
    expect(urls).not.toContain("https://rss.funsites.app/sources/share-google/");
    expect(new Set(urls).size).toBe(urls.length);
    expect(urls).toContain("https://rss.funsites.app/how-to-subscribe/");
    expect(home("a[href='topics/ai-research/']").length).toBeGreaterThan(0);
    for (const url of urls) {
      const path = new URL(url).pathname;
      const page = load(readFileSync(join(site, path, "index.html"), "utf8"));
      expect(page("link[rel=canonical]").attr("href")).toBe(url);
      expect(page("h1")).toHaveLength(1);
      if (path.startsWith("/topics/")) {
        const list = load(readFileSync(join(site, path, "feeds.opml"), "utf8"), { xml: true });
        expect(page(".feed-row").length).toBeGreaterThan(0);
        expect(JSON.parse(page("#catalog").text())).toEqual(catalog);
        expect(list("outline")).toHaveLength(page(".feed-row").length);
        const count = home(`#topics a[href="${path.slice(1)}"] .topic-count`).text();
        expect(Number.parseInt(count, 10)).toBe(list("outline").length);
        expect(list(`outline[xmlUrl="${paused.url}"]`)).toHaveLength(0);
        expect(page(".feed-row").text()).not.toContain("OpenAI News");
      }
      if (path.startsWith("/sources/")) {
        const address = page(".address").text();
        expect(address).toBe(new URL(page(".rss-link").attr("href")!, url).href);
        expect(page("[data-copy]").attr("data-copy")).toBe(page(".rss-link").attr("href"));
        expect(page(".address-title").text()).toMatch(/^(RSS|Atom) feed URL$/);
        expect(page(".check-note").text()).toContain("hourly");
        expect(page(".check-note").text()).toContain("Follow Sources");
        expect(page(".check-note a[href='../../how-to-subscribe/#import']")).toHaveLength(1);
        if (path.includes("claude-code-releases")) {
          expect(page("h1").text()).toBe("Claude Code Releases");
          expect(page(".entries > ul > li").length).toBeLessThanOrEqual(5);
          expect(page(".entries > ul p").length).toBeGreaterThan(0);
          expect(page(".related a[href='../../sources/anthropic/']")).toHaveLength(1);
          expect(page(".source-description").text()).toContain("anthropics/claude-code");
          expect(page(".provenance").text()).toContain("stable releases only");
        }
        if (path.includes("openclaw-releases")) expect(page(".provenance").text()).toContain("includes prereleases");
      }
    }
    for (const slug of ["groq-news", "paulgraham"]) {
      const deployed = readFileSync(join(site, "feeds", `${slug}.xml`), "utf8");
      expect(deployed).toContain(`href="https://rss.funsites.app/feeds/${slug}.xml" rel="self"`);
      expect(deployed.replace("https://rss.funsites.app/feeds/",
        "https://raw.githubusercontent.com/leontloveless/ai-rss-feeds/main/feeds/"))
        .toEqual(readFileSync(join(repository, "feeds", `${slug}.xml`), "utf8"));
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
