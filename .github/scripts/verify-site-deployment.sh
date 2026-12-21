#!/usr/bin/env bash
set -euo pipefail

: "${SITE_URL:?}" "${REVISION:?}"
artifact_dir=dist/site
response=$(mktemp)
trap 'unlink "$response"' EXIT

compare() {
  local path=$1 file=$2
  if ! curl -fsS --max-time 10 -o "$response" "$SITE_URL/$path?revision=$REVISION"; then
    echo "Could not read /${path} for $REVISION." >&2
    return 1
  fi
  if ! cmp -s "$artifact_dir/$file" "$response"; then
    printf 'Production /%s differs from %s for %s.\n' "$path" "$file" "$REVISION" >&2
    cmp "$artifact_dir/$file" "$response" >&2 || true
    shasum -a 256 "$artifact_dir/$file" "$response" >&2
    return 1
  fi
}

sample=$(find "$artifact_dir/feeds" -name '*.xml' -type f -print -quit)
[[ -n "$sample" ]] || { echo 'No RSS file to verify.' >&2; exit 1; }
paths=("" favicon.ico sitemap.xml robots.txt feeds.opml health.json
  topics/ai-research/feeds.opml topics/ai-research/ sources/monzo-blog/ "${sample#"$artifact_dir/"}")

verify() {
  local path file
  compare revision.txt revision.txt || return 1
  for path in "${paths[@]}"; do
    (( SECONDS < deadline )) || return 1
    file=$path
    case "$path" in
      ""|*/) file="${path}index.html" ;;
    esac
    compare "$path" "$file" || return 1
  done
  compare revision.txt revision.txt
}

deadline=$((SECONDS + 75))
for attempt in {1..12}; do
  if verify; then
    echo "Verified production artifacts for $REVISION."
    exit 0
  fi
  if (( attempt == 12 || SECONDS >= deadline )); then
    break
  fi
  sleep 5
done

echo "::error::Production artifacts did not converge to $REVISION before the verification deadline." >&2
exit 1
