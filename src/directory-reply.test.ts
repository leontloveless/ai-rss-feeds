import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const requireFromRoot = createRequire(join(root, "package.json"));
const updateDirectoryReply = requireFromRoot("./.github/scripts/update-directory-reply.cjs");
const runScript = Object.getPrototypeOf(async () => {}).constructor;
const add = Bun.YAML.parse(readFileSync(join(root, ".github/workflows/add_feed.yml"), "utf8")) as {
  jobs: { "add-feed": { steps: { name?: string; with?: { script?: string } }[] } };
};
const report = add.jobs["add-feed"].steps.find(step => step.name === "Report result")?.with?.script;
const deploy = Bun.YAML.parse(readFileSync(join(root, ".github/workflows/deploy_site.yml"), "utf8")) as {
  jobs: { "directory-preview": { steps: { name?: string; with?: { script?: string } }[] } };
};
const followUp = deploy.jobs["directory-preview"].steps
  .find(step => step.name === "Verify the source page and edit the original reply")?.with?.script;

const feedUrl = "https://publisher.example/feed.xml";
const siteUrl = "https://rss.example";
const pageUrl = `${siteUrl}/sources/publisher-example/`;
const prUrl = "https://github.com/example/feeds/pull/146";
const repo = { owner: "example", repo: "feeds" };

async function withIntake(check: (flow: Awaited<ReturnType<typeof intake>>) => Promise<void>) {
  const temp = mkdtempSync(join(tmpdir(), "directory-reply-"));
  try {
    await check(await intake(temp));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

async function intake(temp: string) {
  if (!report || !followUp) throw new Error("The intake and deploy scripts must be present.");
  const runId = 555;
  const comment = {
    id: 777,
    body: "",
    issue_url: "https://api.github.com/repos/example/feeds/issues/145",
    user: { login: "github-actions[bot]" },
  };
  const edits: number[] = [];
  const outputs = new Map();
  const issues = {
    async createComment({ body }: { body: string }) {
      comment.body = body;
      return { data: comment };
    },
    async getComment() {
      return { data: comment };
    },
    async updateComment({ comment_id, body }: { comment_id: number; body: string }) {
      edits.push(comment_id);
      comment.body = body;
    },
    async update() {},
    async removeLabel() {},
  };
  const github = { rest: { issues } };
  const env = {
    RUNNER_TEMP: temp, RESULT: "new_native", VERIFIED: "true", PUBLISHED: "true",
    FEED_URL: feedUrl, PR_URL: prUrl, CONFIG_NAME: "publisher-example",
  };
  await runScript("github", "context", "core", "process", "require", report)(
    github, { repo, issue: { number: 145 }, runId },
    { setOutput: (key: string, value: string) => outputs.set(key, value) },
    { env }, requireFromRoot,
  );

  const directory = join(temp, "directory-preview");
  const metadata = readFileSync(join(temp, "directory-preview.json"), "utf8");
  await Bun.write(join(directory, "directory-preview.json"), metadata);
  return {
    comment,
    edits,
    outputs,
    async afterDeployment(fetchPage: (url: string) => Promise<Response>) {
      await runScript("github", "context", "process", "require", followUp)(
        github, { repo, payload: { workflow_run: { id: runId } } }, { env: { ...env, SITE_URL: siteUrl } },
        (name: string) => name.endsWith("update-directory-reply.cjs")
          ? (input: object) => updateDirectoryReply({ ...input, fetchPage })
          : requireFromRoot(name),
      );
    },
  };
}

test("native intake replies immediately and successful deployment edits the same comment once", async () => {
  await withIntake(async flow => {
    expect(flow.comment.body).toContain(`Subscribe: ${feedUrl}`);
    expect(flow.comment.body).toContain(prUrl);
    expect(flow.comment.body).not.toContain(pageUrl);
    expect(flow.outputs.get("directory-preview")).toBe("true");

    const fetchPage = async (url: string) => {
      expect(url).toBe(pageUrl);
      return new Response(`<link rel="canonical" href="${url}">`, {
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    };
    await flow.afterDeployment(fetchPage);
    await flow.afterDeployment(fetchPage);

    expect(flow.edits).toEqual([flow.comment.id]);
    expect(flow.comment.body).toContain(`Subscribe: ${feedUrl}`);
    expect(flow.comment.body).toContain(`[Preview in AI RSS Feeds](${pageUrl})`);
  });
});

test("missing or incorrect directory pages leave the immediate reply intact", async () => {
  await withIntake(async flow => {
    const original = flow.comment.body;
    await expect(flow.afterDeployment(async () => new Response(null, { status: 404 })))
      .rejects.toThrow("could not be verified");
    await expect(flow.afterDeployment(async () => new Response(`<link rel="canonical" href="${siteUrl}/">`, {
      headers: { "content-type": "text/html" },
    }))).rejects.toThrow("could not be verified");
    expect(flow.edits).toEqual([]);
    expect(flow.comment.body).toBe(original);
  });
});

test("a comment on another issue cannot be edited by the deployment", async () => {
  await withIntake(async flow => {
    flow.comment.issue_url = "https://api.github.com/repos/example/feeds/issues/3";
    await expect(flow.afterDeployment(async () => { throw new Error("Unexpected page request"); }))
      .rejects.toThrow("target comment");
    expect(flow.edits).toEqual([]);
  });
});
