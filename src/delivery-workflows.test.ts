import { expect, test } from "bun:test";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const scripts = join(import.meta.dir, "../.github/scripts");
const candidate = "a".repeat(40);
const base = "b".repeat(40);

function fixture(run: (root: string, env: NodeJS.ProcessEnv, write: (name: string, content: string) => void) => void) {
  const root = mkdtempSync(join(tmpdir(), "feed-delivery-"));
  const env = { ...process.env, PATH: `${join(root, "bin")}:${process.env.PATH}`, FIXTURE: root };
  function write(name: string, content: string) {
    const file = join(root, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    if (name.startsWith("bin/")) chmodSync(file, 0o755);
  }
  write("bin/sleep", "#!/bin/bash\nexit 0\n");
  try {
    run(root, env, write);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function runPublication(scenario: string) {
  let result: ReturnType<typeof Bun.spawnSync> | undefined;
  let attempts = "";
  let cleanup = "";
  let published = "";
  fixture((root, env, write) => {
    write(".github/scripts/check-feed-commit.sh", "test \"$1\" = \"$CANDIDATE\"\n");
    write("attempts", "");
    write("cleanup", "");
    write("output", "");
    write("bin/git", `#!/bin/bash
case "$1" in
  diff) exit 1 ;;
  -c) exit 0 ;;
  rev-parse) if [[ "$2" == HEAD ]]; then echo "$CANDIDATE"; else echo "$BASE"; fi ;;
  ls-remote)
    if [[ "$SCENARIO" == moved && -s "$FIXTURE/attempts" ]]; then echo changed; else echo "$BASE"; fi ;;
  push)
    if [[ "$3" == --delete ]]; then
      echo "$4" > "$FIXTURE/cleanup"
    elif [[ "$3" == "$CANDIDATE:refs/heads/main" ]]; then
      prior=$(wc -l < "$FIXTURE/attempts")
      echo attempt >> "$FIXTURE/attempts"
      if [[ "$SCENARIO" == unrelated ]]; then
        echo 'unrelated push error' >&2
        exit 1
      elif [[ "$SCENARIO" == permanent ]] || (( prior == 0 )); then
        echo 'GH006: Protected branch update failed.' >&2
        echo 'Required status check "feed/verify" is expected.' >&2
        exit 1
      fi
    fi ;;
  *) exit 1 ;;
esac
`);
    write("bin/gh", `#!/bin/bash
[[ "$2" == "repos/example/feeds/commits/$CANDIDATE/statuses" ]] || exit 1
state=success
reporter='github-actions[bot]'
run_url='https://github.com/example/feeds/actions/runs/42'
case "$SCENARIO" in
  missing) echo '[]'; exit 0 ;;
  wrong-reporter) reporter='another-app[bot]' ;;
  wrong-run) run_url='https://github.com/example/feeds/actions/runs/41' ;;
  failing-status) state=failure ;;
esac
printf '[{"id":14,"context":"feed/verify","state":"%s","creator":{"login":"%s"},"target_url":"%s"}]\\n' "$state" "$reporter" "$run_url"
`);
    result = Bun.spawnSync(["bash", join(scripts, "publish-feed-update.sh"), "chore: update feeds"], {
      cwd: root,
      env: { ...env, SCENARIO: scenario, CANDIDATE: candidate, BASE: base, GITHUB_RUN_ID: "42",
        GITHUB_RUN_ATTEMPT: "1", GITHUB_REPOSITORY: "example/feeds", GITHUB_SERVER_URL: "https://github.com",
        GITHUB_OUTPUT: join(root, "output") },
      stdout: "pipe", stderr: "pipe",
    });
    attempts = readFileSync(join(root, "attempts"), "utf8");
    cleanup = readFileSync(join(root, "cleanup"), "utf8");
    published = readFileSync(join(root, "output"), "utf8");
  });
  return { exitCode: result?.exitCode, attempts: attempts.trim().split("\n").filter(Boolean).length,
    cleanup: cleanup.trim(), published };
}

test("a transient expected-check rejection retries the original candidate and cleans up", () => {
  expect(runPublication("transient")).toEqual({
    exitCode: 0, attempts: 2, cleanup: "refs/heads/feed-publish/42-1", published: "published=true\n",
  });
});

test("publication stays failed after unverified, stale, unrelated or repeated rejection", () => {
  for (const scenario of ["missing", "wrong-reporter", "wrong-run", "failing-status", "moved", "unrelated", "permanent"]) {
    expect(runPublication(scenario)).toEqual({
      exitCode: 1, attempts: scenario === "permanent" ? 3 : 1,
      cleanup: "refs/heads/feed-publish/42-1", published: "",
    });
  }
});

test("deployment verifies complete bodies after the revision matches and fails if they stay stale", () => {
  for (const scenario of ["transient", "permanent"]) {
    fixture((root, env, write) => {
      for (const file of ["index.html", "favicon.ico", "sitemap.xml", "robots.txt", "feeds.opml", "health.json",
        "topics/ai-research/feeds.opml", "topics/ai-research/index.html",
        "sources/monzo-blog/index.html", "feeds/example.xml"]) write(`dist/site/${file}`, `new ${file}\n`);
      write("dist/site/revision.txt", `${candidate}\n`);
      write("bin/curl", `#!/bin/bash
target=""
while [[ $# -gt 1 ]]; do
  if [[ "$1" == -o ]]; then target=$2; shift 2; else shift; fi
done
path=${'${1#https://example.com/}'}
path=${'$'}{path%%\\?*}
case "$path" in ""|*/) path="${'$'}{path}index.html" ;; esac
echo "$path" >> "$FIXTURE/requests"
if [[ "$path" == index.html && ( "$SCENARIO" == permanent || ! -f "$FIXTURE/first" ) ]]; then
  echo old > "$target"
  touch "$FIXTURE/first"
else
  cp "dist/site/$path" "$target"
fi
`);
      const result = Bun.spawnSync(["bash", join(scripts, "verify-site-deployment.sh")], {
        cwd: root, env: { ...env, SITE_URL: "https://example.com", REVISION: candidate, SCENARIO: scenario },
        stdout: "pipe", stderr: "pipe",
      });
      expect(result.stderr.toString()).toContain("Production / differs from index.html");
      const requests = readFileSync(join(root, "requests"), "utf8");
      if (scenario === "transient") {
        expect(result.exitCode).toBe(0);
        expect(requests).toContain("health.json\n");
        expect(requests.trim().endsWith("feeds/example.xml\nrevision.txt")).toBe(true);
      } else {
        expect(result.exitCode).toBe(1);
        expect(requests).not.toContain("health.json");
        expect(result.stderr.toString()).toContain("did not converge");
      }
    });
  }
});
