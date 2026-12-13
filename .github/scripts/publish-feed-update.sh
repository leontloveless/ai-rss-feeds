#!/usr/bin/env bash
set -euo pipefail

if git diff --cached --quiet; then
  echo 'No changes to publish'
  exit 0
fi

git -c user.name='ai-rss-feeds[bot]' -c user.email='ai-rss-feeds[bot]@users.noreply.github.com' commit -m "$1"
sha=$(git rev-parse HEAD)
base=$(git rev-parse 'HEAD^')
current=$(git ls-remote --exit-code origin refs/heads/main | cut -f1)
if [[ "$base" != "$current" ]]; then
  echo 'main changed after preparation. Rerun the feed update against the latest commit.' >&2
  exit 1
fi
candidate="refs/heads/feed-publish/${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
git push origin "${sha}:${candidate}"
cleanup() {
  git push origin --delete "$candidate" || echo "Could not delete candidate ref $candidate" >&2
}
trap cleanup EXIT

bash .github/scripts/check-feed-commit.sh "$sha"
git push origin "${sha}:refs/heads/main"
echo 'published=true' >> "$GITHUB_OUTPUT"
