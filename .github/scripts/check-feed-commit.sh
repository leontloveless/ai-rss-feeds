#!/usr/bin/env bash
set -euo pipefail

sha=${1:-}
if [[ ! "$sha" =~ ^[0-9a-f]{40}$ ]]; then
  echo 'Usage: check-feed-commit.sh <commit-sha>' >&2
  exit 1
fi
: "${GITHUB_REPOSITORY:?}" "${GITHUB_SERVER_URL:?}" "${GITHUB_RUN_ID:?}"

check_checkout() {
  if [[ "$(git rev-parse HEAD)" != "$sha" ]] ||
    ! git diff --quiet HEAD -- || ! git diff --cached --quiet; then
    echo "Expected a clean checkout of $sha." >&2
    exit 1
  fi
}

check_checkout
bun run check
check_checkout

gh api --silent --method POST "repos/$GITHUB_REPOSITORY/statuses/$sha" \
  --raw-field state=success \
  --raw-field context=feed/verify \
  --raw-field 'description=Repository checks passed' \
  --raw-field "target_url=$GITHUB_SERVER_URL/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID"
