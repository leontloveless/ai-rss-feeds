import { readFileSync, readdirSync } from "node:fs";
import { basename, join } from "node:path";
import { validateSelectorSyntax } from "./parser.js";
import { normalizeUrl } from "./subscription.js";
import type { FeedConfig } from "./types.js";

type Fields = Record<string, unknown>;

function object(value: unknown, field: string): Fields {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${field} must be an object`);
  }
  return value as Fields;
}

function nonEmptyString(value: unknown, field: string): string {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${field} must be a non-empty string`);
  }
  return value;
}

function optionalStrings(fields: Fields, path: string, ...keys: string[]): void {
  for (const key of keys) {
    if (fields[key] !== undefined && typeof fields[key] !== "string") {
      throw new Error(`${path}${key} must be a string`);
    }
  }
}

function requireHttpUrl(value: unknown, field: string): void {
  const url = URL.parse(nonEmptyString(value, field));
  if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
    throw new Error(`${field} must be an absolute HTTP(S) URL`);
  }
}

function validateCss(config: Fields): void {
  const selectors = object(config.selectors, "selectors");
  nonEmptyString(selectors.articleList, "selectors.articleList");
  if (selectors.requiredLinks !== undefined) nonEmptyString(selectors.requiredLinks, "selectors.requiredLinks");
  nonEmptyString(selectors.title, "selectors.title");
  if (selectors.articleItem !== undefined) {
    nonEmptyString(selectors.articleItem, "selectors.articleItem");
  }
  for (const key of ["date", "description"]) {
    if (selectors[key] != null && typeof selectors[key] !== "string") {
      throw new Error(`selectors.${key} must be a string or null`);
    }
  }

  const link = object(selectors.link, "selectors.link");
  const source = nonEmptyString(link.source, "selectors.link.source");
  if (source !== "text" && !/^attr:[^\s]+$/.test(source)) {
    throw new Error('selectors.link.source must be "text" or "attr:<attribute>"');
  }
  optionalStrings(link, "selectors.link.", "selector", "prefix");
  optionalStrings(config, "", "dateFormat");
}

function validateJson(value: unknown): void {
  const json = object(value, "jsonExtraction");
  nonEmptyString(json.scriptSelector, "jsonExtraction.scriptSelector");
  nonEmptyString(json.dataPath, "jsonExtraction.dataPath");
  const fields = object(json.fields, "jsonExtraction.fields");
  nonEmptyString(fields.title, "jsonExtraction.fields.title");
  nonEmptyString(fields.link, "jsonExtraction.fields.link");
  optionalStrings(fields, "jsonExtraction.fields.", "date", "description");
  optionalStrings(json, "jsonExtraction.", "linkTemplate");
}

function validateReleases(value: unknown): void {
  const release = object(value, "githubReleasesExtraction");
  nonEmptyString(release.owner, "githubReleasesExtraction.owner");
  nonEmptyString(release.repo, "githubReleasesExtraction.repo");
  if (release.includePrerelease !== undefined && typeof release.includePrerelease !== "boolean") {
    throw new Error("githubReleasesExtraction.includePrerelease must be a boolean");
  }
  if (release.limit !== undefined &&
      (typeof release.limit !== "number" || !Number.isInteger(release.limit) || release.limit < 1)) {
    throw new Error("githubReleasesExtraction.limit must be a positive integer");
  }
}

function validateRss(value: unknown): void {
  const rss = object(value, "rssExtraction");
  requireHttpUrl(rss.feedUrl, "rssExtraction.feedUrl");
  const { mediaType } = rss;
  if (mediaType !== undefined && mediaType !== "application/rss+xml" && mediaType !== "application/atom+xml") {
    throw new Error("rssExtraction.mediaType must be application/rss+xml or application/atom+xml");
  }
  if (rss.linkRewrite !== undefined) {
    const rewrite = object(rss.linkRewrite, "rssExtraction.linkRewrite");
    nonEmptyString(rewrite.from, "rssExtraction.linkRewrite.from");
    nonEmptyString(rewrite.to, "rssExtraction.linkRewrite.to");
  }
  optionalStrings(rss, "rssExtraction.", "categoryLinkPrefix");
}

function validateChangelog(value: unknown): void {
  if (value === undefined) return;
  const changelog = object(value, "changelogExtraction");
  optionalStrings(changelog, "changelogExtraction.", "versionPattern", "datePattern", "linkTemplate");
  const { sections } = changelog;
  if (sections !== undefined && (!Array.isArray(sections) || sections.some((part) => typeof part !== "string"))) {
    throw new Error("changelogExtraction.sections must be an array of strings");
  }
}

export function parseFeedConfig(value: unknown, source: string): FeedConfig {
  try {
    const config = object(value, "config");
    const name = nonEmptyString(config.name, "name");
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name)) {
      throw new Error("name must be a lowercase slug");
    }
    requireHttpUrl(config.url, "url");
    nonEmptyString(config.createdAt, "createdAt");
    optionalStrings(config, "", "lastHealed");
    if (config.subscriptionPaused !== undefined &&
        (config.parserMode !== "external" || typeof config.subscriptionPaused !== "boolean")) {
      throw new Error("subscriptionPaused must be a boolean on a native feed");
    }

    const feed = object(config.feed, "feed");
    nonEmptyString(feed.title, "feed.title");
    nonEmptyString(feed.language, "feed.language");
    if (typeof feed.description !== "string") throw new Error("feed.description must be a string");
    optionalStrings(feed, "feed.", "author");

    switch (config.parserMode) {
      case undefined:
      case "css": validateCss(config); break;
      case "json": validateJson(config.jsonExtraction); break;
      case "github-releases": validateReleases(config.githubReleasesExtraction); break;
      case "rss":
      case "external": validateRss(config.rssExtraction); break;
      case "changelog": validateChangelog(config.changelogExtraction); break;
      default: throw new Error(`unsupported parserMode ${JSON.stringify(config.parserMode)}`);
    }

    return value as FeedConfig;
  } catch (error) {
    throw new Error(`Invalid config (${source}): ${(error as Error).message}`);
  }
}

export function readFeedConfig(filePath: string): FeedConfig {
  let value: unknown;
  try {
    value = JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(`Cannot read config (${filePath}): ${(error as Error).message}`);
  }
  const config = parseFeedConfig(value, filePath);
  if (basename(filePath) !== `${config.name}.json`) {
    throw new Error(`Invalid config (${filePath}): name must match the filename`);
  }
  return config;
}

export function checkUpstream(config: FeedConfig, upstreams: Map<string, string>): void {
  if (config.parserMode !== "external" && config.parserMode !== "rss") return;
  const key = normalizeUrl(config.rssExtraction.feedUrl);
  const existing = upstreams.get(key);
  if (existing) throw new Error(`rssExtraction.feedUrl is already registered by ${existing}`);
  upstreams.set(key, config.name);
}

if (import.meta.main) {
  const configDir = join(import.meta.dir, "..", "configs");
  const files = readdirSync(configDir).filter((name) => name.endsWith(".json")).sort();
  let errors = 0;
  const upstreams = new Map<string, string>();
  for (const file of files) {
    try {
      const config = readFeedConfig(join(configDir, file));
      checkUpstream(config, upstreams);
      const selectorErrors = validateSelectorSyntax(config);
      if (selectorErrors.length > 0) throw new Error(selectorErrors.join("\n  "));
    } catch (error) {
      console.error(`${file}: ${(error as Error).message}`);
      errors++;
    }
  }
  console.log(`${files.length - errors}/${files.length} feed configs valid`);
  if (files.length === 0 || errors > 0) process.exitCode = 1;
}
