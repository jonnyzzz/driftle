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
if [ "$tree" != "$(git rev-parse "$deployed^{tree}")" ]; then
  commit=$(git commit-tree "$tree" -p "$deployed" -m "Publish driftle.dev from $source")
  git push "$remote" "$commit:refs/heads/website"
fi

if ! current=$(gh api "$api" --jq '.cname // ""' 2>&1); then
  case "$current" in
    *"HTTP 404"*) gh api --silent -X POST "$api" -f build_type=legacy -f 'source[branch]=website' -f 'source[path]=/' ;;
    *) fail "$current" ;;
  esac
elif [ -n "$current" ] && [ "$current" != driftle.dev ]; then
  fail "Unexpected Pages domain: $current"
fi
gh api --silent -X PUT "$api" -f build_type=legacy -f 'source[branch]=website' -f 'source[path]=/' -f cname=driftle.dev
gh api "$api" --jq '{status,source,cname,https_enforced,certificate:.https_certificate.state}'
if [ "$(gh api "$api" --jq '.https_enforced')" != true ]; then
  if ! gh api --silent -X PUT "$api" -F https_enforced=true; then
    echo 'Check apex DNS and rerun after GitHub provisions the certificate.' >&2
    exit 1
  fi
fi
curl -fsS --max-time 15 https://driftle.dev/ | grep -F '<title>Driftle' >/dev/null || fail 'Site not verified yet. Check GitHub Pages build, DNS and TLS.'
echo 'Verified https://driftle.dev/'
