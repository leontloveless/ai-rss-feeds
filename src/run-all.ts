#!/usr/bin/env bun

import { appendFileSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { readFeedConfig } from "./feed-config.js";
import { inspectNativeFeed } from "./feed-verification.js";
import { prepareFeed } from "./prepare-feed.js";
import { loadSnapshot, savePreparedFeed, recordError } from "./snapshot.js";

const CONFIGS_DIR = join(import.meta.dir, "..", "configs");
const FEEDS_DIR = join(import.meta.dir, "..", "feeds");

type FeedResult =
  | { name: string; status: "passed"; items: number; checks: string }
  | { name: string; status: "failed" | "skipped"; reason: string };

async function processFeed(filename: string, validateOnly: boolean): Promise<FeedResult> {
  const name = filename.slice(0, -".json".length);
  let generated = false;
  try {
    const config = readFeedConfig(join(CONFIGS_DIR, filename));
    generated = config.parserMode !== "external";
    console.log(`
📡 ${name} (${config.url})`);
    if (config.parserMode === "external") {
      if (!validateOnly) {
        return { name, status: "skipped", reason: "native RSS; no generated feed" };
      }
      if (config.subscriptionPaused) throw new Error("Subscriptions paused");
      const { itemCount } = await inspectNativeFeed(config.rssExtraction.feedUrl);
      return { name, status: "passed", items: itemCount, checks: "upstream RSS/Atom and article links" };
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
      checks: "structure, deduplication, dates, reachability, XML, snapshot regression",
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (!validateOnly && generated) {
      try {
        recordError(name, reason);
      } catch (snapshotError) {
        console.error(`Could not record failure for ${name}: ${(snapshotError as Error).message}`);
      }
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
  const skipped = results.filter(result => result.status === "skipped").length;
  const summary = `Results: ${results.length - failed.length - skipped} success, ${failed.length} failed, ${skipped} skipped`;
  console.log(`\n📊 ${summary}`);

  if (!validateOnly && process.env.GITHUB_STEP_SUMMARY) {
    const failures = failed.map(result => {
      const line = describeResult(result).replace(/\s+/g, " ");
      return `- ${line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}`;
    });
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, ["## Feed update", "", summary, "", ...failures, ""].join("\n"));
  }

  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("Fatal:", error.message);
  process.exitCode = 1;
});
