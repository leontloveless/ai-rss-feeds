import { expect, test } from "bun:test";
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

function runUpdater(args: string[]) {
  const root = mkdtempSync(join(tmpdir(), "feed-updater-"));
  try {
    cpSync(import.meta.dir, join(root, "src"), { recursive: true });
    symlinkSync(join(import.meta.dir, "../node_modules"), join(root, "node_modules"));
    mkdirSync(join(root, "configs"));
    for (const name of ["working", "empty"]) {
      writeFileSync(join(root, "configs", `${name}.json`), JSON.stringify({
        name,
        url: `https://example.com/${name}`,
        feed: { title: name, language: "en", description: name },
        selectors: { articleList: "article", title: "h2", date: "time", link: { selector: "a", source: "attr:href" } },
        createdAt: "2025-01-01T00:00:00Z",
      }));
    }
    const preload = join(root, "fetch.ts");
    writeFileSync(preload, `globalThis.fetch = async (input, init) => {
      if (init?.method === "HEAD") return new Response(null);
      if (String(input).endsWith("/empty")) return new Response("<main></main>");
      return new Response(["first", "second"].map((name, index) =>
        '<article><h2>' + name + '</h2><time>2025-01-0' + (2 - index) + '</time><a href="/' + name + '">Link</a></article>'
      ).join(""));
    };`);
    const summary = join(root, "summary.md");
    const { exitCode, stdout, stderr } = Bun.spawnSync(
      [process.execPath, "--preload", preload, join(root, "src/run-all.ts"), ...args],
      { env: { ...process.env, GITHUB_STEP_SUMMARY: summary }, stdout: "pipe", stderr: "pipe" },
    );
    return {
      exitCode,
      output: stdout.toString() + stderr.toString(),
      feed: existsSync(join(root, "feeds/working.xml")),
      failureSnapshot: existsSync(join(root, "cache/empty.json")),
      summary: existsSync(summary),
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
  expect(result).toMatchObject({ exitCode: 1, feed: false, failureSnapshot: false, summary: false });
  expect(result.output).toContain("working: passed (2 items)");
  expect(result.output).toContain("empty: failed");
});

test("an update saves partial progress while returning a failing status", () => {
  const result = runUpdater([]);
  expect(result).toMatchObject({ exitCode: 1, feed: true, failureSnapshot: true, summary: true });
  expect(result.output).toContain("1 success, 1 failed, 0 skipped");
});
