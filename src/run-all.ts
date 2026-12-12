#!/usr/bin/env bun

import { appendFileSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { readFeedConfig } from "./feed-config.js";
import type { FeedConfig } from "./types.js";
import { fetchHTML, fetchGitHubAPI } from "./fetcher.js";
import { inspectNativeFeed } from "./feed-verification.js";
import { enrichDates } from "./date-enricher.js";
import { parseArticles } from "./parser.js";
import { validate } from "./validator.js";
import { generateRSS } from "./generator.js";
import { loadSnapshot, saveSnapshot, recordError } from "./snapshot.js";

const CONFIGS_DIR = join(import.meta.dir, "..", "configs");
const FEEDS_DIR = join(import.meta.dir, "..", "feeds");

type FeedResult =
  | { name: string; status: "passed"; items: number; checks: string }
  | { name: string; status: "failed" | "skipped"; reason: string };

function loadConfigs(name?: string): FeedConfig[] {
  return readdirSync(CONFIGS_DIR)
    .filter(file => name === undefined ? file.endsWith(".json") : file === `${name}.json`)
    .map(file => readFeedConfig(join(CONFIGS_DIR, file)));
}

async function processFeed(config: FeedConfig, validateOnly: boolean): Promise<FeedResult> {
  const { name } = config;
  console.log(`\n📡 ${name} (${config.url})`);

  try {
    if (config.parserMode === "external") {
      if (!validateOnly) {
        return { name, status: "skipped", reason: "native RSS; no generated feed" };
      }
      const { itemCount } = await inspectNativeFeed(config.rssExtraction.feedUrl);
      return { name, status: "passed", items: itemCount, checks: "upstream RSS/Atom and article links" };
    }

    let source: string;
    switch (config.parserMode) {
      case "github-releases": {
        const { owner, repo, limit } = config.githubReleasesExtraction;
        source = await fetchGitHubAPI(owner, repo, limit);
        break;
      }
      case "rss":
        source = await fetchHTML(config.rssExtraction.feedUrl);
        break;
      default:
        source = await fetchHTML(config.url);
    }

    let articles = await parseArticles(source, config);
    if (articles.length === 0) throw new Error("No articles parsed");

    if (config.parserMode !== "github-releases" && config.parserMode !== "rss") {
      const datedCount = articles.filter(article => article.date != null).length;
      if (datedCount < articles.length * 0.5) articles = await enrichDates(articles);
    }

    const xml = generateRSS(articles, config);
    const result = await validate(articles, xml, loadSnapshot(name));
    for (const warning of result.warnings) console.warn(`  ⚠️  ${warning}`);
    if (!result.valid) throw new Error(result.errors.join("; "));

    if (!validateOnly) {
      mkdirSync(FEEDS_DIR, { recursive: true });
      writeFileSync(join(FEEDS_DIR, `${name}.xml`), xml);
      saveSnapshot(name, articles);
    }
    return {
      name,
      status: "passed",
      items: articles.length,
      checks: "structure, deduplication, dates, reachability, XML, snapshot regression",
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    if (!validateOnly) recordError(name, reason);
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
  const configs = loadConfigs(values.name);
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
