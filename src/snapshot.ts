/**
 * Snapshot read/write for regression tracking.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, renameSync, rmSync } from "fs";
import { dirname, join } from "path";
import { observe } from "./feed-health.js";
import type { Article, FeedConfig, Snapshot } from "./types.js";

const CACHE_DIR = join(import.meta.dir, "..", "cache");

function snapshotPath(feedName: string): string {
  return join(CACHE_DIR, `${feedName}.json`);
}

export function loadSnapshot(feedName: string): Snapshot | null {
  const path = snapshotPath(feedName);
  if (!existsSync(path)) return null;
  try {
    return JSON.parse(readFileSync(path, "utf-8")) as Snapshot;
  } catch {
    return null;
  }
}

export function savePreparedFeed(
  config: FeedConfig,
  { xml, articles }: { xml: string; articles: Article[] },
  register = false,
): void {
  const root = join(import.meta.dir, "..");
  const previous = loadSnapshot(config.name);
  const now = new Date();
  const months = articles.filter(a => a.dateMonth && !a.date).map(a => [a.link, a.dateMonth]);
  const snapshot: Snapshot = {
    ...observe(previous, now, true),
    lastSuccess: now.toISOString(),
    firstSeenAt: Object.fromEntries(articles.filter(a => !a.date).map(a => [
      a.link, previous?.firstSeenAt?.[a.link] ?? now.toISOString(),
    ])),
    months: months.length ? Object.fromEntries(months) : undefined,
    articleCount: articles.length,
    countVersion: 2,
    knownLinks: articles.map(article => article.link),
    consecutiveErrors: 0,
  };
  const files = [
    { dest: join(root, "feeds", `${config.name}.xml`), data: xml },
    { dest: snapshotPath(config.name), data: JSON.stringify(snapshot, null, 2) },
  ];
  if (register) {
    const dest = join(root, "configs", `${config.name}.json`);
    if (existsSync(dest)) throw new Error(`Feed ${config.name} is already registered`);
    files.push({ dest, data: JSON.stringify(config, null, 2) });
  }

  const stage = mkdtempSync(join(root, ".feed-write-"));
  const applied: { dest: string; backup?: string }[] = [];
  let keepBackups = false;
  try {
    const prepared = files.flatMap(({ dest, data }, index) => {
      mkdirSync(dirname(dest), { recursive: true });
      const old = existsSync(dest) ? readFileSync(dest) : undefined;
      if (old?.equals(Buffer.from(data))) return [];
      const backup = old && join(stage, `old-${index}`);
      if (old && backup) writeFileSync(backup, old);
      const next = join(stage, `new-${index}`);
      writeFileSync(next, data);
      return [{ dest, backup, next }];
    });
    for (const item of prepared) {
      renameSync(item.next, item.dest);
      applied.push(item);
    }
  } catch (error) {
    try {
      for (const { dest, backup } of applied.reverse()) {
        if (backup) renameSync(backup, dest);
        else rmSync(dest);
      }
    } catch (restoreError) {
      keepBackups = true;
      throw new Error(`Could not restore prior feed files. Backups are in ${stage}`, { cause: restoreError });
    }
    throw error;
  } finally {
    if (!keepBackups) rmSync(stage, { recursive: true, force: true });
  }
}

function writeObservation(name: string, snapshot: Snapshot) {
  mkdirSync(CACHE_DIR, { recursive: true });
  const temp = snapshotPath(name) + ".tmp";
  writeFileSync(temp, JSON.stringify(snapshot, null, 2));
  renameSync(temp, snapshotPath(name));
}

export function saveNativePreview(name: string, itemCount: number, preview: NonNullable<Snapshot["preview"]>) {
  const now = new Date();
  writeObservation(name, {
    ...observe(loadSnapshot(name), now, true),
    lastSuccess: now.toISOString(),
    articleCount: itemCount,
    knownLinks: preview.map(item => item.link),
    consecutiveErrors: 0,
    preview,
  });
}

export function recordError(feedName: string, error: string): void {
  const existing = loadSnapshot(feedName);
  const snapshot: Snapshot = existing || {
    lastSuccess: "",
    articleCount: 0,
    knownLinks: [],
    consecutiveErrors: 0,
  };
  snapshot.consecutiveErrors++;
  snapshot.lastError = error;
  writeObservation(feedName, { ...snapshot, ...observe(existing, new Date(), false) });
}
