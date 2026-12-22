# Driftle

See unfinished Git work across human and agent worktrees. Driftle is in development. No hosted service or CLI release is available yet.

- [Website](website/index.html) for driftle.dev. Open locally without a build.
- [Client transport prototype](client/api.mjs) for the planned `git driftle` command. Run `node --test client/api.test.mjs` with Node 22 or newer. Tests use synthetic data and mocked HTTP.

The intended flow is `git driftle enroll` with a one-use code from your dashboard, followed by `git driftle track` for each selected clone. The client talks only to https://api.driftle.dev. Its short-lived JWT can upload installation reports and read installation config. A separate refresh secret renews the JWT.

The prototype accepts count-only snapshots. The command line, credential storage, scheduler, Git discovery and optional local approval for sharing selected diffs are still planned. Server settings can pause or slow reports. They cannot change the destination, enroll a repository or grant approval to send code.

Do not submit real codes, tokens or private patches in issues.

## Publishing driftle.dev

Keep edits on `main` under `website/`. After pushing to `main`, run `bash scripts/pages.sh` with SSH and GitHub CLI access. It selects GitHub Actions as the Pages source if needed and publishes the committed directory to the root of `website`. It preserves the domain and HTTPS settings.

The [workflow source](website/.github/workflows/pages.yml) becomes `.github/workflows/pages.yml` on the deployment branch. Only pushes to `website` trigger the build. GitHub Actions prepares the static files without workflow metadata, deploys the Pages artifact and checks https://driftle.dev/ over HTTPS. See [Actions](https://github.com/jonnyzzz/driftle/actions) for build and deployment results.

### If the github-pages environment rejects the website branch

A repository administrator can run `bash scripts/repair-pages.sh` with GitHub CLI. It checks that the deployment matches `main:website`, adds the exact `website` branch to an existing custom environment allowlist if missing, then retries the failed Actions run and verifies the live page. It leaves reviewers, other rules and the domain intact. If the environment requires protected branches, the script stops for manual review.
