module.exports = async function updateDirectoryReply({ github, repo, runId, reply, siteUrl, fetchPage = fetch }) {
  const { issueNumber, commentId, slug } = reply;
  if (!Number.isSafeInteger(issueNumber) || issueNumber < 1 ||
      !Number.isSafeInteger(commentId) || commentId < 1 ||
      typeof slug !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    throw new Error('Invalid directory preview metadata.');
  }

  const site = new URL(siteUrl);
  if (site.protocol !== 'https:' || site.href !== `${site.origin}/`) {
    throw new Error('SITE_URL must be a production HTTPS origin.');
  }
  const pageUrl = new URL(`/sources/${slug}/`, site).href;
  const marker = `<!-- directory-preview:${runId}:${slug} -->`;
  const preview = `[Preview in AI RSS Feeds](${pageUrl})`;
  const params = { ...repo, comment_id: commentId };
  const { data: comment } = await github.rest.issues.getComment(params);
  const expectedIssue = `/repos/${repo.owner}/${repo.repo}/issues/${issueNumber}`;
  const body = comment.body;
  if (comment.user?.login !== 'github-actions[bot]' ||
      new URL(comment.issue_url).pathname !== expectedIssue ||
      !body?.endsWith(`\n\n${marker}`)) {
    throw new Error('The target comment is not the original native-feed reply for this run.');
  }
  if (body.split('\n').includes(preview)) return;

  const page = await fetchPage(pageUrl, { redirect: 'error', signal: AbortSignal.timeout(10000) });
  if (page.status !== 200 || !page.headers.get('content-type')?.startsWith('text/html') ||
      !(await page.text()).includes(`<link rel="canonical" href="${pageUrl}">`)) {
    throw new Error(`The deployed directory page could not be verified: ${pageUrl}`);
  }

  await github.rest.issues.updateComment({
    ...params,
    body: `${body.slice(0, -marker.length)}${preview}\n\n${marker}`,
  });
};
