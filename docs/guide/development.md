# Development

Use Node.js 24 LTS, npm, Python 3.11+ and Docker Compose v2. From the checkout
root, start with a clean dependency installation and run the checks.

```sh
npm ci
npm run check
npm test
npm run build
npx playwright install chromium webkit
npm run e2e
npx playwright test mobile.spec.ts --browser=webkit
python3 -m unittest discover -s scripts/ci
docker compose config --quiet
```

`npm start` serves the built application at http://127.0.0.1:3000. Use a
disposable ledger for manual tests.

```sh
DATA_DIR="$(mktemp -d)" npm start
```

For a local container, run `docker compose up -d` from the repository root.
Compose builds the checkout, publishes on http://127.0.0.1:8080 and stores
the SQLite database in the project's `cashflow-data` volume. Use
`CASHFLOW_PORT` to change the host port. Keep the port local because there is
no login. Stop with `docker compose down`. Adding `-v` would delete the ledger.

Use `docker build -t cashflow:test .` and `scripts/ci/smoke.sh cashflow:test`
to check startup, page, API, health, runtime user and write access in a
temporary container. The script needs Bash, curl and jq.

## Releases

A pull request runs **CI** with read-only access. The workflow checks types,
unit tests, the production build, release scripts, Compose, Chromium and mobile scenarios in WebKit,
then builds and tests a container. **Nightly CI** runs the application checks
on changed code and can be dispatched manually.

### Test a merge on Edge

A push to `main` starts **Docker Edge**. If only documentation or review
skills changed since the verified Edge revision, the existing tags stay in
place. A manual run on `main` forces a build. Application checks run before
the native amd64 and arm64 jobs push separate images to GHCR by digest.
Each job starts its image and probes the API. The final job verifies both
platforms, revision and version before moving `edge`. Check the run summary
for `edge-<first 12 SHA characters>` and the manifest digest.

Edge versions use the previous stable version (initially 0.0.0), the number
of first-parent commits since that tag, and the short commit ID. For example,
`1.2.0-dev.3+abcdef123456` identifies the third commit after v1.2.0.

Test a published build with a separate Compose project and volume. If GHCR
requires authentication, log in with package read permission first.

```sh
CASHFLOW_TAG=edge CASHFLOW_PORT=8081 docker compose -p cashflow-edge up -d --pull always --no-build
docker compose -p cashflow-edge down
```

Use a versioned tag in place of `edge` to reproduce a particular build.
The moving tags `stable` and `latest` exist only after the first stable release.
Back up real data before upgrades. Never run two instances against one volume.
Restore a compatible backup when reverting across database migrations.

### Publish Stable

Publish only on explicit request. Start from the full verified Edge commit
on `main`. If a documentation change left Edge behind, dispatch `edge.yml`
on `main` and verify that revision first. Resolve any failed nightly run and
rerun **Nightly CI** before proceeding.

1. Dispatch **Publish stable release** on `main` with `dry_run` enabled and
   the complete commit ID in `expected_sha`. The workflow compares the
   branch, Edge alias and revision tag, reruns CI and checks the candidate
   again before semantic-release reads the Conventional Commits.
2. Check the preview. A fix normally increments the patch version. A feature
   increments the minor version. A `BREAKING CHANGE:` footer increments the
   major version. Documentation alone normally produces no release.
3. For publication, repeat with the same SHA and clear `dry_run`. If the
   branch moved, verify the new Edge build and repeat the preview.
4. Verify the GitHub release, `vX.Y.Z` tag and both architectures in the
   image summary. The registry tags are `X.Y.Z`, `X.Y`, `X`, `stable` and
   `latest`. If the tag exists but image publication failed, rerun the
   failed jobs on that release run and verify the resulting digest.

### Review old images

**GHCR Edge retention report** lists old revision tags for review. It keeps
the latest 30 builds, all builds from the last 14 days, ties at the cutoff,
shared tags and untagged manifests out of the report. It never deletes
images. An untagged manifest may still belong to a multi-platform release.
