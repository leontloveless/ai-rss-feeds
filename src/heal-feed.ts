#!/usr/bin/env bun

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { parseFeedConfig, readFeedConfig } from "./feed-config.js";
import { generateConfig } from "./llm.js";
import { loadFeedSource, prepareFeed } from "./prepare-feed.js";
import { loadSnapshot } from "./snapshot.js";
import type { FeedConfig } from "./types.js";

export function applyExtractionProposal(original: FeedConfig, proposed: FeedConfig): FeedConfig {
  const metadata = {
    name: original.name,
    url: original.url,
    feed: original.feed,
    createdAt: original.createdAt,
    lastHealed: original.lastHealed,
  };
  switch (proposed.parserMode) {
    case "changelog":
      return { ...metadata, parserMode: "changelog", changelogExtraction: proposed.changelogExtraction };
    case "json":
      return { ...metadata, parserMode: "json", jsonExtraction: proposed.jsonExtraction };
    case "css":
    case undefined:
      return { ...metadata, parserMode: proposed.parserMode, selectors: proposed.selectors, dateFormat: proposed.dateFormat };
    default:
      throw new Error("A repair proposal must contain an HTML, JSON, or changelog extraction rule");
  }
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { "proposal-file": { type: "string" } },
  });
  const [name] = positionals;
  if (positionals.length !== 1 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name ?? "")) {
    throw new Error("Usage: bun run heal <feed-name> [--proposal-file <path>]");
  }
  const root = join(import.meta.dir, "..");
  const config = readFeedConfig(join(root, "configs", `${name}.json`));
  if (config.parserMode === "external") {
    console.log("External native RSS config; no generated feed to repair.");
    return;
  }

  const source = await loadFeedSource(config);
  const baseline = loadSnapshot(name);
  const xmlPath = join(root, "feeds", `${name}.xml`);
  const publishedXml = existsSync(xmlPath) ? readFileSync(xmlPath, "utf8") : undefined;
  const current = await prepareFeed(config, { source, baseline, publishedXml });
  if ("xml" in current) {
    console.log(`${name}: current rules passed (${current.publishedCount} items)`);
    return;
  }
  if (config.parserMode === "rss" || config.parserMode === "github-releases" || current.stage !== "extract") throw new Error(current.reason);

  const proposal = parseFeedConfig(applyExtractionProposal(config, await generateConfig(config.url, source, current.reason)),
    "repair proposal");
  const verified = await prepareFeed(proposal, { source, baseline, publishedXml });
  if (!("xml" in verified)) throw new Error(`Repair proposal failed: ${verified.reason}`);

  const json = JSON.stringify(proposal, null, 2);
  const output = values["proposal-file"];
  if (output) writeFileSync(output, json, { flag: "wx" });
  else console.log(json);
  console.error(`${name}: candidate requires review (${verified.publishedCount} items)`);
  process.exitCode = 2;
}

if (import.meta.main) {
  main().catch((error: Error) => {
    console.error("Fatal:", error.message);
    process.exitCode = 1;
  });
}
