# Driftle

See unfinished Git work across human and agent worktrees. Driftle is in development. No hosted service or CLI release is available yet.

- [Website](website/index.html) for driftle.dev. Open locally without a build.
- [Client transport prototype](client/api.mjs) for the planned `git driftle` command. Run `node --test client/api.test.mjs` with Node 22 or newer. Tests use synthetic data and mocked HTTP.

The intended flow is `git driftle enroll` with a one-use code from your dashboard, followed by `git driftle track` for each selected clone. The client talks only to https://api.driftle.dev. Its short-lived JWT can upload installation reports and read installation config. A separate refresh secret renews the JWT.

The prototype accepts count-only snapshots. The command line, credential storage, scheduler, Git discovery and optional local approval for sharing selected diffs are still planned. Server settings can pause or slow reports. They cannot change the destination, enroll a repository or grant approval to send code.

Do not submit real codes, tokens or private patches in issues.

## Publishing driftle.dev

Keep all edits on `main`. After pushing changes to `website/`, run `bash scripts/pages.sh` with SSH access and GitHub CLI signed in as a repository administrator. It publishes only the committed contents of that directory to the root of the generated `website` branch, configures GitHub Pages, and checks HTTPS. Do not edit the deployment branch directly.

For the apex domain, use the [GitHub Pages DNS records](https://docs.github.com/en/pages/configuring-a-custom-domain-for-your-github-pages-site/managing-a-custom-domain-for-your-github-pages-site). Keep the separate API hostname out of the Pages configuration.
