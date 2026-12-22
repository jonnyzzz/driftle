#!/bin/bash
# Publish only the website directory from the pushed main branch.
set -euo pipefail
cd "$(dirname "$0")/.."
export GH_HOST=github.com
repo=jonnyzzz/driftle
api="repos/$repo/pages"
remote="git@github.com:$repo.git"
fail() { echo "$1" >&2; exit 1; }

# Fetch into isolated refs so the working tree and checked-out branches stay untouched.
git fetch --no-tags "$remote" refs/heads/main:refs/driftle/source refs/heads/website:refs/driftle/deployed
source=$(git rev-parse refs/driftle/source)
deployed=$(git rev-parse refs/driftle/deployed)
tree=$(git rev-parse "$source:website")
[ "$(git show "$tree:CNAME")" = driftle.dev ] || fail 'Expected driftle.dev in website/CNAME'
git cat-file -e "$tree:index.html"
git cat-file -e "$tree:.nojekyll"
git cat-file -e "$tree:.github/workflows/pages.yml"

# Change only the publishing method. Keep the existing domain and TLS settings.
if [ "$(gh api "$api" --jq .build_type)" != workflow ]; then
  gh api --silent -X PUT "$api" -f build_type=workflow
fi
if [ "$tree" != "$(git rev-parse "$deployed^{tree}")" ]; then
  commit=$(git commit-tree "$tree" -p "$deployed" -m "Publish driftle.dev from $source")
  git push "$remote" "$commit:refs/heads/website"
  deployed=$commit
else
  echo 'The website branch already matches main:website.'
fi

echo "Check the Deploy driftle.dev run for $deployed at https://github.com/$repo/actions"
