# Driftle

See unfinished Git work across human and agent worktrees. The [website](https://driftle.dev/) shows branches, commit diffs and overlapping pull requests in public GitHub repositories. The local worktree collector and paid private access are in development.

Driftle is a project by [Eugene Petrenko](https://jonnyzzz.com/).
[Sponsor Driftle on GitHub](https://github.com/sponsors/jonnyzzz), see [other ways to support it](https://jonnyzzz.com/support),
or [work with me](https://jonnyzzz.com/services/).

- [Website](website/index.html) runs without a build. Explore the fictional Orbit monorepo or enter a public GitHub URL. The browser reads the default branch, up to 100 listed branches, the latest 100 commits on the selected branch and the ten most recently updated open pull requests directly from GitHub. Select a commit to load its diff. With no PR changes, the latest commit opens automatically. Each PR or commit includes up to 100 files. No authentication or persistent storage is used. GitHub rate limits apply.
- [File tree](website/tree.js) nests changed files with folders first and joins single-folder chains. Small change sets open fully. Larger ones open the selected file, the first overlaps and as many folders as fit in about 60 rows. Arrow keys, Home, End and Enter work in the tree. Markup lives in [view.js](website/view.js), the fictional repository in [demo.js](website/demo.js) and page state in [app.js](website/app.js).
- [Overlap detection](website/diff.js) compares old-side line coordinates and insertion boundaries for matching paths and target revisions. This is a review hint. Merge bases can differ, patches can be missing and semantic conflicts may have no shared lines. Confirm the result with Git. Run `node --test client/*.test.*` to test the parser and transport.
- [Client transport prototype](client/api.mjs) for the planned `git driftle` command. Run `node --test client/api.test.mjs` with Node 22 or newer. Tests use synthetic data and mocked HTTP.

The intended flow is `git driftle enroll` with a one-use code from your dashboard, followed by `git driftle track` for each selected clone. The planned worktree reporter sends snapshots only to https://api.driftle.dev. Its short-lived JWT can upload installation reports and read installation config. A separate refresh secret renews the JWT.

The prototype accepts count-only snapshots. The reporting commands, credential storage, scheduler, Git discovery and optional local approval for sharing selected diffs are still planned. Server settings can pause or slow reports. They cannot change the destination, enroll a repository or grant approval to send code.

Do not submit real codes, tokens or private patches in issues.

## CLI and MCP

Use Node.js 22+ and Git 2.45+ on macOS or Linux. In the Driftle checkout run:

```sh
npm ci --ignore-scripts
export PATH="$PWD:$PATH"
git driftle --help
```

From your project, choose the check that answers your question:

```sh
git driftle overlaps microsoft/vscode
git driftle overlaps microsoft/vscode src/vs/editor/editor.api.ts 40 60
git driftle merge-check main feature/auth
```

- **Who might touch my lines?** The public scan uses the same GitHub sample and diff parser as the website. Without a path it lists shared files. Supply a path to include individual PRs, and an optional one-based inclusive target line range to check a proposed edit against those PRs. File-level pair comparisons remain separate from the proposed range. Only the public repository slug and PR numbers go to GitHub. Results include up to 20 files, 20 positions per PR and counts. No matches in a sample do not guarantee safety.
- **Will these two commits merge?** In a trusted, full local checkout, `merge-check` runs Git merge-tree against two branch names or commit IDs using a temporary object store and default merge drivers. It returns up to 100 conflicting paths and a count. It does not fetch, switch branches, edit files or include uncommitted changes. Your project’s custom merge drivers or later tests may yield different results. CLI exit codes are 0 for a completed scan or clean merge, 2 for a Git conflict and 1 for an error.

### MCP over stdio

Set the executable and working directory to absolute paths for your MCP host. The server exposes only the capabilities enabled at launch. No network listener or credentials are required.

```json
{
  "mcpServers": {
    "driftle": {
      "command": "/absolute/path/to/driftle/git-driftle",
      "args": ["mcp", "--repo", "owner/project", "--local"],
      "cwd": "/absolute/path/to/project"
    }
  }
}
```

- `--repo owner/project` enables `driftle_overlaps` with optional `path`, `start` and `end`. The repository is fixed by the operator. Example request: `{"path":"src/session.ts","start":42,"end":45}`.
- `--local` enables `driftle_merge_check` with `{"base":"main","head":"feature/auth"}` in the server's working directory. Only enable it for an agent allowed to see local commit IDs and conflicting filenames. Omit it for public-only checks.

Treat filenames, author and branch names as untrusted data. No tool publishes plans, reserves files, merges code or sees other agents' unpublished changes.

## Publishing driftle.dev

Keep edits on `main` under `website/`. After pushing to `main`, run `bash scripts/pages.sh` with SSH and GitHub CLI access. It selects GitHub Actions as the Pages source if needed and publishes the committed directory to the root of `website`. It preserves the domain and HTTPS settings.

The [workflow source](website/.github/workflows/pages.yml) becomes `.github/workflows/pages.yml` on the deployment branch. Only pushes to `website` trigger the build. GitHub Actions prepares the static files without workflow metadata, deploys the Pages artifact and checks https://driftle.dev/ over HTTPS. See [Actions](https://github.com/jonnyzzz/driftle/actions) for build and deployment results.

### If the github-pages environment rejects the website branch

A repository administrator can run `bash scripts/repair-pages.sh` with GitHub CLI. It checks that the deployment matches `main:website`, adds the exact `website` branch to an existing custom environment allowlist if missing, then retries the failed Actions run and verifies the live page. It leaves reviewers, other rules and the domain intact. If the environment requires protected branches, the script stops for manual review.

## Activity replay

The demo simulates recent worktree events. Click a folder to inspect the latest example diff. Public replay filters the selected branch’s latest 100 commits by commit timestamp. Older commits in that sample remain available in the picker. Live refresh checks the selected branch every five minutes while visible. The inspected diff stays pinned. Reconnect to refresh the branch list and pull request patches. A busy repository can have gaps outside the sample. No server stores this history.

Select one day or one week to play that interval in about 20 seconds at 1×. Pause, scrub or switch to 2× and 4×. Custom ranges are a paid preview only. Stripe checkout is not enabled.
