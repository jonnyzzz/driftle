#!/bin/bash
# Allow only the intended deployment branch in an existing custom policy.
# Leave reviewers, other allowed branches, Pages source, domain and TLS alone.
set -euo pipefail
export GH_HOST=github.com
repo=jonnyzzz/driftle
api="repos/$repo"
env_api="$api/environments/github-pages"
policies="$env_api/deployment-branch-policies"
fail() { echo "$*" >&2; exit 1; }

# Only authorize a deployment of the reviewed website subtree.
source=$(gh api "$api/contents?ref=main" --jq '.[] | select(.type=="dir" and .name=="website") | .sha')
head=$(gh api "$api/branches/website" --jq .commit.sha)
tree=$(gh api "$api/git/commits/$head" --jq .tree.sha)
[ -n "$source" ] && [ "$source" = "$tree" ] || fail 'website differs from main:website. Review the branch before deploying.'
[ "$(gh api "$api/pages" --jq '[.build_type,.cname] | join(" ")')" = 'workflow driftle.dev' ] ||
  fail 'Expected GitHub Actions and driftle.dev in Pages settings. Nothing changed.'

policy=$(gh api "$env_api" --jq 'if .deployment_branch_policy == null then "open" elif .deployment_branch_policy.custom_branch_policies then "custom" else "protected" end')
case "$policy" in
  custom)
    allowed=$(gh api --paginate "$policies?per_page=100" --jq '.branch_policies[] | select(.type=="branch" and .name=="website") | .name')
    if [ -z "$allowed" ]; then
      gh api --silent -X POST "$policies" -f type=branch -f name=website
      echo 'Added the website branch to the github-pages environment.'
    fi ;;
  open) ;;
  *) fail 'Environment permits protected branches only. Review branch protection in GitHub. No rules changed.' ;;
esac

run=$(gh api "$api/actions/runs?branch=website&head_sha=$head&event=push&per_page=100" \
  --jq '[.workflow_runs[] | select(.path==".github/workflows/pages.yml")][0].id // empty')
[ -n "$run" ] || fail 'No Pages workflow run found for this website commit.'
[ "$(gh api "$api/branches/website" --jq .commit.sha)" = "$head" ] || fail 'Branch changed. Check the latest run.'
result=$(gh api "$api/actions/runs/$run" --jq '.conclusion // .status')
case "$result" in
  success) ;;
  failure|cancelled|timed_out|startup_failure)
    gh run rerun "$run" --repo "$repo"
    gh run watch "$run" --repo "$repo" --exit-status --compact ;;
  *) gh run watch "$run" --repo "$repo" --exit-status --compact ;;
esac
curl -fsS --max-time 20 https://driftle.dev/ | grep -F '<title>Driftle' >/dev/null ||
  fail 'Deployment finished but https://driftle.dev/ did not serve the expected page.'
echo 'Verified https://driftle.dev/'
