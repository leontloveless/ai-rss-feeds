import { expect, test } from "bun:test";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { load } from "cheerio";
import { readFeedConfig } from "./feed-config.js";
import { generateTable } from "./update-readme.js";

test("the directory exposes available RSS and Atom feeds and hides paused subscriptions", () => {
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
      env: { ...process.env, SITE_URL: "https://rss.funsites.app" },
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
    for (const slug of ["groq-news", "paulgraham"]) {
      expect(readFileSync(join(site, "feeds", `${slug}.xml`)))
        .toEqual(readFileSync(join(repository, "feeds", `${slug}.xml`)));
    }
  } finally {
    rmSync(fixture, { recursive: true, force: true });
  }
});
