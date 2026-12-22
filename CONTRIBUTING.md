# Contributing

Thanks for your interest in contributing! Please follow our [Code of Conduct](./CODE_OF_CONDUCT.md).
Report security issues as described in [SECURITY.md](./SECURITY.md), not in public issues.

For bugs and feature requests, open a GitHub issue. For other questions, contact us at
[info@deepset.ai](mailto:info@deepset.ai).

## Setup

Use Node.js 24, as CI does (`isolated-vm`, which n8n's packages depend on, doesn't build on Node 26
yet).

```bash
npm install
npm run build
npm run lint
npm run format:check
npm run test
```

Use `npm run format` to apply Prettier.

Optionally enable the pre-commit hook (`.githooks/pre-commit`), which checks the formatting of the
files you commit and runs `npm run lint`:

```bash
git config core.hooksPath .githooks
```

If it fails, run `npm run format` or `npm run lint:fix` and stage the changes. You can skip it with
`git commit --no-verify`; CI runs the same checks. (It isn't set up by an npm `prepare` script,
because n8n forbids lifecycle scripts in community node packages.)

## Local development

Run the node in a local n8n instance. `n8n-node dev` (CLI 1.x) starts n8n in a container, so you
need Docker or Podman running (set `CONTAINER_ENGINE=docker|podman` to pick one):

```bash
npm run dev:docker    # builds the node, starts n8n at http://localhost:5678 and recompiles on change
```

Use `npm run dev:docker` rather than `npm run dev`. `n8n-node dev` mounts the whole project into the
container, including `node_modules`, and n8n then loads every `*.node.js` file in it as a node. A
dev dependency ships such files (`@stoplight/prism-cli`, through `@jsdevtools/ono`), so n8n crashes
on start with `require(...).isomorphic is not a constructor`. We saw this with `@n8n/node-cli` 1.7.3
and the `docker.n8n.io/n8nio/n8n:latest` image (n8n 2.43.6) in December 2026. Earlier CLI versions
(0.x) don't use a container. `dev:docker` runs the same container with `node_modules` masked by an
empty folder. Switch back to `npm run dev` once n8n fixes this.

- The script reloads n8n after every successful compile (`POST /rest/dev/reload`), so refresh the
  browser to see a change. Edits to icons or JSON files need `npm run build` first.
- Pin the n8n version with `N8N_IMAGE`, for example
  `N8N_IMAGE=docker.n8n.io/n8nio/n8n:<version> npm run dev:docker`.
- Use another port with `N8N_PORT=5679 npm run dev:docker`.
- Workflows and credentials live in one Docker volume per image, named `n8n-dev-data-<image>` (n8n
  can't go back to an older version on a database a newer one has migrated). List them with
  `docker volume ls` and remove one with `docker volume rm <name>` for a fresh instance.

### Linting

```bash
npm run lint
npm run lint:fix
```

The package is n8n Cloud eligible, so `lint` runs in two passes: n8n's cloud-eligible ruleset over
`nodes credentials package.json`, then the non-cloud ruleset (`eslint.test.config.mjs`) over
`test/`, which would otherwise flag the `vitest` import.

`npm run cloud-scan` runs the two checks n8n applies when a node is submitted for verification:

1. A lint pass over the source code, ignoring `eslint-disable` comments to match n8n’s review.
2. Scan the built package with n8n’s community-package scanner.

### Testing

```bash
npm run test            # unit tests (vitest)
npm run test:contract   # contract tests against the OpenAPI spec, see below
```

### Contract tests

`contract-tests/` validates the nodes against the Haystack Enterprise Platform's OpenAPI spec. By
default it starts a local [Prism](https://github.com/stoplightio/prism) mock server from the
published spec (`https://docs.cloud.deepset.ai/openapi.yaml`), so no credentials are needed. To use
a local spec file: `CONTRACT_SPEC=./openapi.yaml npm run test:contract`. See
`contract-tests/src/registry/` for what is covered.

## Pull requests

1. Branch from `main`. External contributors: fork the repo first. deepset maintainers: clone the
   repo directly.
2. Keep changes focused, add or update tests, and update the package's `CHANGELOG.md` for
   user-visible changes.
3. Make sure lint, format check, build and tests pass. CI runs them on every PR.

By contributing, you agree that your contributions are licensed under the [MIT License](./LICENSE).

## CI

`.github/workflows/ci.yml` runs on every pull request and on every push to `main`:

- **lint-and-build**: lint, Prettier format check and build.
- **test**: unit tests.
- **contract-tests**: checks the nodes against a mock of the published Haystack Enterprise Platform
  OpenAPI spec (no credentials needed).
- **cloud-scan**: runs n8n's community-package scanner against the built package, the same checks
  n8n applies when a node is submitted for verification.
- **latest-n8n**: builds and tests against the `n8n-workflow` and `n8n-core` versions that the
  latest n8n release ships.

Run the same checks locally:
`npm run lint && npm run format:check && npm run build && npm run test`.

## Releasing

Maintainers only. Pushing a `v<version>` tag triggers
[`.github/workflows/publish.yml`](./.github/workflows/publish.yml), which re-runs the contract tests
and n8n's scan, then publishes the package to npm with a provenance statement (required by n8n for
verified community nodes).

### Create a release

1. **Prepare the release in a pull request.** Set the new `version` in `package.json` and move the
   `CHANGELOG.md` entries from `Unreleased` to a heading with that version. Merge the pull request
   into `main` after CI passes.
2. **Check `main`.** Pull the latest `main` and confirm the merge commit contains the version bump.
   The tag must point at this commit, and the tag version must match `package.json`: the workflow
   publishes the version in `package.json`, not the one in the tag name.
3. **Create and push the tag.** From a clean checkout of `main`:

   ```bash
   git checkout main && git pull
   git tag -a v0.2.1 -m "@deepset-ai/n8n-nodes-haystack-enterprise 0.2.1"
   git push origin v0.2.1
   ```

   Or in the GitHub UI: **Releases → Draft a new release → Choose a tag**, type the new tag name,
   select **Create new tag on publish**, set the target to `main`, add release notes and click
   **Publish release**.

4. **Watch the workflow.** Open the **Actions** tab and follow the **Publish** run. It lints, builds
   and publishes. It fails, without publishing, if the contract tests, the n8n scan or the build
   fail.
5. **Verify.** On [npmjs.com](https://www.npmjs.com/) check that the new version is listed and shows
   the **Provenance** badge linking to the workflow run. Then install it in a test n8n instance and
   import one of the example workflows.

### If a release fails

- **Failed before publishing** (tests, scan or build): fix the problem in a pull request. Then
  delete the tag (`git push --delete origin <tag> && git tag -d <tag>`) and tag the fixed commit.
- **Already published to npm:** a version can never be published twice. Bump the version and release
  again, and deprecate the bad one with `npm deprecate <package>@<version> "<reason>"`.
