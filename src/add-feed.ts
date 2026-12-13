#!/usr/bin/env bun
/**
 * Add a new feed: fetch HTML → LLM generates config → validate → save.
 *
 * Usage:
 *   bun run src/add-feed.ts https://ollama.com/blog
 *   GITHUB_TOKEN=xxx bun run src/add-feed.ts https://example.com/blog
 */

import { fetchHTML } from "./fetcher.js";
import { generateConfig } from "./llm.js";
import { prepareFeed } from "./prepare-feed.js";
import { savePreparedFeed } from "./snapshot.js";
import { rawFeedUrl } from "./subscription.js";

const MAX_PARSE_ATTEMPTS = 3;

async function main() {
  const url = process.argv[2];
  if (!url || !url.startsWith("http")) {
    console.error("Usage: bun run src/add-feed.ts <blog-url>");
    console.error("Example: bun run src/add-feed.ts https://ollama.com/blog");
    process.exit(1);
  }

  console.log(`\n🆕 Adding feed for: ${url}\n`);

  // 1. Fetch HTML
  console.log("⬇️  Fetching HTML...");
  const html = await fetchHTML(url);
  console.log(`✅ Fetched ${(html.length / 1024).toFixed(1)}KB`);

  const createdAt = new Date().toISOString();
  let feedback: string | undefined;
  for (let attempt = 1; attempt <= MAX_PARSE_ATTEMPTS; attempt++) {
    console.log(`🤖 Generating config via LLM (attempt ${attempt}/${MAX_PARSE_ATTEMPTS})...`);
    const config = { ...await generateConfig(url, html, feedback), createdAt };
    const prepared = await prepareFeed(config, { source: html });
    if ("reason" in prepared) {
      if (prepared.stage !== "extract") throw new Error(prepared.reason);
      feedback = `The selectors ${JSON.stringify(config.selectors)} returned ${prepared.articles.length} articles. ` +
        `Fix these extraction errors using stable selectors from the page: ${prepared.reason}`;
      console.warn(feedback);
      continue;
    }
    for (const warning of prepared.warnings) console.warn(`⚠️  ${warning}`);
    savePreparedFeed(config, prepared, true);
    console.log(`✅ Added ${config.name} (${prepared.publishedCount} items)`);
    console.log(`📖 Subscribe: ${rawFeedUrl(config.name)}`);
    return;
  }
  throw new Error(`Failed to generate a valid feed config: ${feedback ?? "unknown extraction error"}`);
}

main().catch((err) => {
  console.error("Fatal:", err.message);
  process.exit(1);
});
