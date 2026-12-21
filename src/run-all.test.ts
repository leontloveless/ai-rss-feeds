import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

interface FixtureFailure {
  name: string;
  response?: ResponseInit;
}

function runUpdater(
  args: string[],
  failures: FixtureFailure[] = [{ name: "empty" }],
  hasPublishedRSS = true,
) {
  const [{ name: failedFeed }] = failures;
  const sourceUrl = (name: string) => name === "deeplearning-ai"
    ? "https://www.deeplearning.ai/the-batch" : `https://example.com/${name}`;
  const root = mkdtempSync(join(tmpdir(), "feed-updater-"));
  try {
    cpSync(import.meta.dir, join(root, "src"), { recursive: true });
    symlinkSync(join(import.meta.dir, "../node_modules"), join(root, "node_modules"));
    mkdirSync(join(root, "configs"));
    for (const name of ["working", ...failures.map(({ name }) => name)]) {
      writeFileSync(join(root, "configs", `${name}.json`), JSON.stringify({
        name,
        url: sourceUrl(name),
        feed: { title: name, language: "en", description: name },
        selectors: { articleList: "article", title: "h2", date: "time", link: { selector: "a", source: "attr:href" } },
        createdAt: "2025-01-01T00:00:00Z",
      }));
    }
    mkdirSync(join(root, "feeds"));
    mkdirSync(join(root, "cache"));
    const lastPublished = '<?xml version="1.0"?><rss version="2.0"><channel><title>last good</title><item><title>still here</title><link>https://example.com/old</link><guid>https://example.com/old</guid></item></channel></rss>';
    const lastSuccess = "2025-01-01T00:00:00Z";
    const rssPath = join(root, "feeds", `${failedFeed}.xml`);
    const snapshotPath = join(root, "cache", `${failedFeed}.json`);
    if (hasPublishedRSS) writeFileSync(rssPath, lastPublished);
    writeFileSync(snapshotPath, JSON.stringify({
      lastSuccess, articleCount: 1, knownLinks: ["https://example.com/old"], consecutiveErrors: 0,
    }));
    const preload = join(root, "fetch.ts");
    const responses = failures.map(({ name, response }) => [sourceUrl(name), response ?? {}]);
    writeFileSync(preload, `const responses = new Map(${JSON.stringify(responses)});
    globalThis.fetch = async (input, init) => {
      if (init?.method === "HEAD") return new Response(null);
      if (responses.has(String(input))) return new Response("<main></main>", responses.get(String(input)));
      return new Response(["first", "second"].map((name, index) =>
        '<article><h2>' + name + '</h2><time>2025-01-0' + (2 - index) + '</time><a href="/' + name + '">Link</a></article>'
      ).join(""));
    };`);
    const summary = join(root, "summary.md");
    const output = join(root, "outputs");
    const { exitCode, stdout, stderr } = Bun.spawnSync(
      [process.execPath, "--preload", preload, join(root, "src/run-all.ts"), ...args],
      { env: { ...process.env, GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output }, stdout: "pipe", stderr: "pipe" },
    );
    const observation = JSON.parse(readFileSync(snapshotPath, "utf8"));
    return {
      exitCode,
      unchanged: hasPublishedRSS ? readFileSync(rssPath, "utf8") === lastPublished : !existsSync(rssPath),
      lastSuccess,
      observation,
      output: stdout.toString() + stderr.toString(),
      feed: existsSync(join(root, "feeds/working.xml")),
      summary: existsSync(summary),
      batch: existsSync(join(root, "cache/_batch.json")) ? JSON.parse(readFileSync(join(root, "cache/_batch.json"), "utf8")) : null,
      markers: existsSync(output) ? readFileSync(output, "utf8") : null,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("a missing named feed fails read-only validation", () => {
  const result = runUpdater(["--validate-only", "--name", "missing"]);
  expect(result.exitCode).toBe(1);
  expect(result.output).toContain("missing");
});

test("validation counts good feeds, reports failures, and writes nothing", () => {
  const result = runUpdater(["--validate-only"]);
  expect(result).toMatchObject({ exitCode: 1, feed: false, unchanged: true, summary: false, batch: null, markers: null, observation: { consecutiveErrors: 0 } });
  expect(result.output).toContain("working: passed (2 items)");
  expect(result.output).toContain("empty: failed");
});

test("an update saves partial progress while returning a failing status", () => {
  const result = runUpdater([]);
  expect(result).toMatchObject({ exitCode: 1, feed: true, unchanged: true, summary: true,
    observation: { lastSuccess: result.lastSuccess, articleCount: 1, knownLinks: ["https://example.com/old"], consecutiveErrors: 1 } });
  expect(result.output).toContain("1 success, 1 failed, 0 skipped");
  expect(result.batch).toMatchObject({ failed: ["empty"] });
  expect(result.markers).toBe("completed=true\nfailed=1\nknown_source_block=false\n");
});

const challenged = { name: "deeplearning-ai", response: { status: 403, headers: { "cf-mitigated": "challenge" } } };

test("reports the known single-source challenge as a warning candidate without losing health data", () => {
  const result = runUpdater([], [challenged]);
  expect(result).toMatchObject({ exitCode: 1, feed: true, unchanged: true,
    observation: { lastSuccess: result.lastSuccess, consecutiveErrors: 1 },
    batch: { failed: ["deeplearning-ai"] },
    markers: "completed=true\nfailed=1\nknown_source_block=true\n" });
  expect(result.observation.lastError).toContain("cf-mitigated: challenge");
  expect(runUpdater(["--validate-only"], [challenged])).toMatchObject({ exitCode: 1, markers: null });
});

test("requires a retained feed, another success and an exact match for the warning", () => {
  expect(runUpdater([], [challenged], false).markers).toContain("known_source_block=false");
  expect(runUpdater(["--name", "deeplearning-ai"], [challenged]).markers).toContain("known_source_block=false");
  expect(runUpdater([], [{ name: "deeplearning-ai", response: { status: 403 } }]).markers)
    .toContain("known_source_block=false");
  expect(runUpdater([], [challenged, { name: "empty" }]).markers).toContain("known_source_block=false");
});

test("native feeds retain previews and last good checks through outages and respect pause", () => {
  const root = mkdtempSync(join(tmpdir(), "feed-native-"));
  try {
    cpSync(import.meta.dir, join(root, "src"), { recursive: true });
    symlinkSync(join(import.meta.dir, "../node_modules"), join(root, "node_modules"));
    mkdirSync(join(root, "configs"));
    const config = {
      name: "native", url: "https://example.com/", parserMode: "external",
      feed: { title: "Native", language: "en", description: "Posts" },
      rssExtraction: { feedUrl: "https://example.com/feed" }, createdAt: "2026-01-01",
    };
    const file = join(root, "configs/native.json");
    writeFileSync(file, JSON.stringify(config));
    const preload = join(root, "fetch.ts");
    const run = (...args: string[]) => Bun.spawnSync([process.execPath, "--preload", preload, join(root, "src/run-all.ts"), ...args],
      { env: { ...process.env, GITHUB_STEP_SUMMARY: "", GITHUB_OUTPUT: "" }, stdout: "pipe", stderr: "pipe" });
    const articles = Array.from({ length: 7 }, (_, index) =>
      `<item><title>News ${index}</title><link>https://example.com/${index}</link></item>`).join("");
    writeFileSync(preload, `globalThis.fetch = async () => new Response('<rss version="2.0"><channel>${articles}</channel></rss>');`);
    expect(run("--validate-only").exitCode).toBe(0);
    expect(existsSync(join(root, "cache"))).toBe(false);
    expect(run().exitCode).toBe(0);
    const snapshot = () => JSON.parse(readFileSync(join(root, "cache/native.json"), "utf8"));
    const good = snapshot();
    expect(good.preview).toHaveLength(5);
    expect(good.articleCount).toBe(7);
    writeFileSync(preload, 'globalThis.fetch = async () => new Response("down", {status:503});');
    expect(run().exitCode).toBe(1);
    const failed = snapshot();
    expect(failed).toMatchObject({ consecutiveErrors: 1, lastSuccess: good.lastSuccess, preview: good.preview });
    writeFileSync(file, JSON.stringify({ ...config, subscriptionPaused: true }));
    expect(run().exitCode).toBe(0);
    expect(snapshot()).toEqual(failed);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
