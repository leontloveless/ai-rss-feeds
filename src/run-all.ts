#!/usr/bin/env bun

import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { readFeedConfig } from "./feed-config.js";
import { publicationPattern } from "./feed-health.js";
import { inspectNativeFeed } from "./feed-verification.js";
import { prepareFeed } from "./prepare-feed.js";
import { loadSnapshot, saveNativePreview, savePreparedFeed, recordError } from "./snapshot.js";

const CONFIGS_DIR = join(import.meta.dir, "..", "configs");
const FEEDS_DIR = join(import.meta.dir, "..", "feeds");

type FeedResult =
  | { name: string; status: "passed"; items: number; checks: string; quiet: boolean }
  | { name: string; status: "failed" | "skipped"; reason: string };

async function processFeed(filename: string, validateOnly: boolean): Promise<FeedResult> {
  const name = filename.slice(0, -".json".length);
  let canRecord = false;
  try {
    const config = readFeedConfig(join(CONFIGS_DIR, filename));
    canRecord = true;
    console.log(`
📡 ${name} (${config.url})`);
    if (config.parserMode === "external") {
      if (config.subscriptionPaused) {
        if (validateOnly) throw new Error("Subscriptions paused");
        return { name, status: "skipped", reason: "Subscriptions paused" };
      }
      const { itemCount, preview } = await inspectNativeFeed(config.rssExtraction.feedUrl);
      if (!validateOnly) saveNativePreview(name, itemCount, preview);
      return { name, status: "passed", items: itemCount, quiet: publicationPattern(preview, Date.now()).quiet,
        checks: "upstream RSS/Atom and article links" };
    }

    const path = join(FEEDS_DIR, `${name}.xml`);
    const publishedXml = existsSync(path) ? readFileSync(path, "utf8") : undefined;
    const prepared = await prepareFeed(config, { baseline: loadSnapshot(name), publishedXml });
    if ("reason" in prepared) throw new Error(prepared.reason);

    for (const warning of prepared.warnings) console.warn(`  ⚠️  ${warning}`);
    if (!validateOnly) savePreparedFeed(config, prepared);
    return {
      name,
      status: "passed",
      items: prepared.publishedCount,
      quiet: publicationPattern(prepared.articles.map(article => ({ date: article.date?.toISOString() })), Date.now()).quiet,
      checks: "structure, deduplication, dates, reachability, XML, snapshot regression",
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (!validateOnly && canRecord) {
      recordError(name, reason);
    }
    return { name, status: "failed", reason };
  }
}

function describeResult(result: FeedResult): string {
  if (result.status === "passed") {
    return `${result.name}: passed (${result.items} items) — ${result.checks}`;
  }
  return `${result.name}: ${result.status} — ${result.reason}`;
}

async function main() {
  const { values } = parseArgs({
    options: { name: { type: "string" }, "validate-only": { type: "boolean" } },
  });
  const validateOnly = values["validate-only"] ?? false;
  const configs = readdirSync(CONFIGS_DIR)
    .filter(file => values.name === undefined ? file.endsWith(".json") : file === `${values.name}.json`)
    .sort();
  if (configs.length === 0) {
    throw new Error(values.name === undefined ? "No feed configs found" : `No feed config found for ${values.name}`);
  }

  const results: FeedResult[] = [];
  for (const config of configs) {
    const result = await processFeed(config, validateOnly);
    results.push(result);
    console.log(describeResult(result));
  }

  const failed = results.filter(result => result.status === "failed");
  const quiet = results.filter(result => result.status === "passed" && result.quiet).map(result => result.name);
  if (quiet.length) console.warn("No recent dated entries. Compare with the publisher:", quiet.join(", "));
  const skipped = results.filter(result => result.status === "skipped").length;
  const passed = results.length - failed.length - skipped;
  const summary = `Results: ${passed} success, ${failed.length} failed, ${skipped} skipped`;
  console.log(`\n📊 ${summary}`);

  if (!validateOnly && process.env.GITHUB_STEP_SUMMARY) {
    const failures = failed.map(result => {
      const line = describeResult(result).replace(/\s+/g, " ");
      return `- ${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}`;
    });
    if (quiet.length) failures.push(`- Check for publication gaps at ${quiet.join(", ")}.`);
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["## Feed update", "", summary, "", ...failures, ""].join("\n"));
  }

  if (!validateOnly && values.name === undefined) {
    const cache = join(import.meta.dir, "..", "cache");
    mkdirSync(cache, { recursive: true });
    const batch = { lastBatch: new Date().toISOString(), failed: failed.map(result => result.name), quiet };
    writeFileSync(join(cache, "_batch.json"), JSON.stringify(batch, null, 2) + "\n");
  }
  if (!validateOnly && process.env.GITHUB_OUTPUT) {
    const [failure] = failed;
    const knownSourceBlock = failed.length === 1 && passed > 0 && failure.status === "failed" &&
      failure.name === "deeplearning-ai" &&
      failure.reason.startsWith("Failed to fetch https://www.deeplearning.ai/the-batch: HTTP 403 — ") &&
      failure.reason.includes("(cf-mitigated: challenge)") &&
      existsSync(join(FEEDS_DIR, "deeplearning-ai.xml")) &&
      Boolean(loadSnapshot("deeplearning-ai")?.lastSuccess);
    appendFileSync(process.env.GITHUB_OUTPUT, `completed=true\nfailed=${failed.length}\nknown_source_block=${knownSourceBlock}\n`);
  }
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("Fatal:", error.message);
  process.exitCode = 1;
});
