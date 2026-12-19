import { expect, test } from "bun:test";
import type { Source } from "./directory.js";
import { sourceCopy } from "./source-copy.js";

const source: Source = {
  slug: "example", label: "Example", title: "Example Blog", description: "Development articles from Example.",
  provider: "Publisher", type: "Blog", language: "English", aliases: [], entries: [],
  paused: false, rss: "https://example.org/feed", address: "https://example.org/feed",
};

test("source pages name the subscribed section instead of displaying a hostname or a raw feed URL", () => {
  const cloudflare = sourceCopy({
    ...source, slug: "cloudflare-com", title: "blog.cloudflare.com", label: "Cloudflare AI",
    description: "External RSS: https://blog.cloudflare.com/tag/ai/rss", provider: "Mirror", xml: "<rss/>",
  });
  expect(cloudflare.heading).toBe("Cloudflare AI Blog");
  expect(cloudflare.title).toContain("Cloudflare AI Blog RSS Feed");
  expect(cloudflare.description).toContain("tagged AI");
  expect(cloudflare.summary).not.toContain("https://");

  const podcast = sourceCopy({ ...source, slug: "podcast", type: "Podcast", language: "Japanese" });
  expect(podcast.heading).toContain("Podcast Summaries");
  expect(podcast.summary).toContain("Japanese");
});

test("release names, repository and channel match the source settings", () => {
  const project: Source = {
    ...source, slug: "claude-code-releases", label: "Claude Code", title: "anthropics/claude-code",
    type: "Release", provider: "GitHub", xml: "<rss/>", prereleases: false,
  };
  const stable = sourceCopy(project);
  expect(stable.heading).toBe("Claude Code Releases");
  expect(stable.description).toContain(project.title);
  expect(stable.summary).toContain("stable versions only");
  expect(sourceCopy({ ...project, prereleases: true }).summary).toContain("stable versions and prereleases");
});

test("a new publisher keeps its own description and actual feed format", () => {
  const atom = sourceCopy({ ...source, mediaType: "application/atom+xml" });
  expect(atom.heading).toBe(source.title);
  expect(atom.title).toContain("Example Blog Atom Feed");
  expect(atom.description).toBe(source.description);
  expect(atom.summary).toBe(source.description);
});

test("paused or missing feeds withhold subscription copy", () => {
  const paused = sourceCopy({ ...source, paused: true, description: source.address });
  expect(paused.summary).toContain("paused");
  expect(paused.description).toBe("");
  expect(Object.values(paused).join(" ")).not.toContain(source.address);
  expect(sourceCopy({ ...source, provider: "Generated" }).summary).toContain("unavailable");
});
