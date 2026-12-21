#!/usr/bin/env bash
set -euo pipefail

if git diff --cached --quiet; then
  echo 'No changes to publish'
  exit 0
fi

git -c user.name='ai-rss-feeds[bot]' -c user.email='ai-rss-feeds[bot]@users.noreply.github.com' commit -m "$1"
sha=$(git rev-parse HEAD)
base=$(git rev-parse 'HEAD^')
require_base() {
  local current
  current=$(git ls-remote --exit-code origin refs/heads/main | cut -f1)
  if [[ "$base" != "$current" ]]; then
    echo 'main changed after preparation. Rerun the feed update against the latest commit.' >&2
    exit 1
  fi
}
require_base
candidate="refs/heads/feed-publish/${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}"
git push origin "${sha}:${candidate}"
cleanup() {
  git push origin --delete "$candidate" || echo "Could not delete candidate ref $candidate" >&2
}
trap cleanup EXIT

bash .github/scripts/check-feed-commit.sh "$sha"
run_url="$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
for attempt in {1..3}; do
  require_base
  if push_output=$(git push origin "${sha}:refs/heads/main" 2>&1); then
    printf '%s\n' "$push_output"
    echo 'published=true' >> "$GITHUB_OUTPUT"
    exit 0
  fi
  printf '%s\n' "$push_output" >&2
  if (( attempt == 3 )) || [[ "$push_output" != *GH006* ]] ||
    [[ "$push_output" != *'Required status check "feed/verify" is expected.'* ]]; then
    exit 1
  fi

  # The status API can show the candidate's result before the protected push accepts it.
  # GitHub remains the final check on the original candidate and branch policy.
  if ! status=$(gh api "repos/$GITHUB_REPOSITORY/commits/$sha/statuses" | jq -er --arg run "$run_url" '
    map(select(.context == "feed/verify")) | first |
    select(.state == "success" and .creator.login == "github-actions[bot]" and .target_url == $run) |
    .id'); then
    echo "No matching successful feed/verify status for $sha in this run." >&2
    exit 1
  fi
  echo "GitHub is still expecting feed/verify for $sha (status $status); retrying the protected push."
  sleep 5
done
