# Contributing to plan-viz

Use feature branches from `master` and Conventional Commits. See
[the architecture](docs/ARCHITECTURE.md) and
[operator workflow](docs/operators/WORKFLOW.md) before changing rendering or
execution contracts.

[AGENTS.md](AGENTS.md) records the project's development principles and
test-driven workflow. Use [upstream maintenance](docs/UPSTREAM_MAINTENANCE.md)
and its [review log](docs/UPSTREAM_REVIEW_LOG.md) to keep DataFusion compatibility
current.

## Setup

Use Node.js 20 or newer.

```sh
git clone https://github.com/YOUR_USERNAME/plan_viz.git
cd plan_viz
npm ci
git switch -c feature/your-change
npm run build
```

`npm run build` uses `tsconfig.build.json` to exclude tests and test helpers from
production output, then runs `scripts/build-plan-dump.cjs` to emit the browser
zstd loader. `npm run proto:gen` regenerates
`src/parsers/plan-dump/generated/metrics_pb.ts` from
`src/parsers/plan-dump/metrics.proto` and requires `protoc` on `PATH`.
`npm run clean` removes `dist/` and `coverage/`.

## Development checks

```sh
npm test                     # All unit and integration tests
npm run test:watch           # Watch mode
npm run test:coverage        # Coverage report and thresholds
npm run lint                 # ESLint
npm run lint:fix             # Apply lint fixes
npm run format               # Format src/**/*.ts
```

Follow the existing TypeScript style and keep changes focused. Jest enforces
80% global coverage for statements, branches, functions, and lines. Add meaningful
regressions for changed behavior, including count/routing evidence and malformed
input where relevant.

CLI behavior is checked both through the compiled command and through direct
in-process tests. Only the latter contribute to Jest's source coverage; browser
and packed-consumer checks are separate evidence. See the
[coverage review](docs/COVERAGE_REVIEW.md) for remaining fallback gaps and the
custom-renderer follow-up found during review.

## Fixtures and visual review

Single-tree fixtures live in `tests/*.sql` with matching
`tests/expected/*.excalidraw`. Distributed fixtures live in
`tests/distributed/*.sql` with matching `tests/distributed/expected/*.excalidraw`.
Source-derived review fixtures live in `tests/upstream/<review-date>/*.sql` with
matching `expected/*.excalidraw` files in that review directory. The integration
suite discovers these review directories automatically. Additional constructed
inputs can keep their separately tested baselines under `expected/derived/`.
The files contain saved EXPLAIN text; tests do not execute SQL. Keep representative
indentation and replace private names with invented names while preserving plan
structure, task counts, and empty partition slots.

Optional views use `tests/plan-views/<case>/input.sql`, a `case.json` map of view
names to API options, and `expected/<view>.excalidraw`. Every case includes a
default scene. These fixtures compare every serialized field and binding;
separate tests compare the new off mode exactly against the legacy API across
the existing SQL corpus. See [PLAN_VIEWS.md](docs/PLAN_VIEWS.md) for private-example
discovery and the optional-view browser checks.

Before delivering optional-view API changes, run
`node scripts/verify-plan-view-package.cjs` after building. It packs a local
archive, verifies the included app guides, typechecks the guide's example against
installed declarations, and checks CommonJS/ESM APIs, both packaged sample plans,
CLI conversion and browser bundling.
It reuses the installed runtime dependencies and does not publish or fetch packages.

Generate one expected drawing after building:

```sh
node dist/cli.js -i tests/distributed/gather_four_tasks.sql \
  -o tests/distributed/expected/gather_four_tasks.excalidraw
npx jest --runInBand --coverage=false tests/integration.test.ts -t gather_four_tasks
```

Review the drawing itself before accepting a changed expected file. Integration
tests normalize generated identifiers, compare scenes, check text bindings, and
require a matching expected drawing for every input in these directories.

For proposed user-visible changes, present current/proposed visualizations and
obtain user approval before integrating the change or adopting expected scenes,
following [the visualization policy](AGENTS.md#visualization-stability-and-user-approval).
Preserve the current default unless the approved proposal explicitly changes it.

For distributed parser, count, and routing work:

```sh
npx jest --runInBand --coverage=false distributed-plan.parser grouped-gather partition-inference upstream-operators
npx playwright install chromium
node scripts/verify-distributed.cjs
node scripts/audit-upstream-operators.cjs /path/to/datafusion-distributed
```

The operator inventory check requires the revision pinned in
[the distributed audit](docs/operators/distributed-datafusion.md). Browser checks
exercise the CLI and actual Excalidraw worker/operator/network-input dragging.
For larger input collections, use [corpus review tooling](docs/CORPUS_REVIEW.md).
Keep external inputs and generated galleries in ignored local directories.

## Before opening a pull request

```sh
npm run clean
npm run build
npm run lint
npm run test:coverage
npm pack --dry-run --ignore-scripts
```

Update affected documentation and the **Unreleased** changelog. Describe the
observable behavior, why it changed, the relevant tests, and remaining limits.
Include fixture paths so reviewers can open the expected drawings. Review
requirements are enforced by repository settings.

## Commits

Use `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, or `chore:` followed by a concrete
description. `npm run commit` opens the Commitizen prompt. For example:

```text
fix: connect grouped gather streams to their receiving operators
test: cover empty padding in uneven gathers
docs: explain distributed stream bundles and task slots
```

## CI and releases

[ci-cd.yml](.github/workflows/ci-cd.yml) runs on pull requests targeting `master`,
pushes to `master`, and `v*` tags. It runs lint, coverage tests on Node 20, 22, and
latest, then a production build and packed-consumer API/sample checks. Only a
pushed version tag triggers publishing.
Merging a feature PR does not publish a package.

For a release:

1. Review relevant upstream changes since the last completed
   [compatibility review](docs/UPSTREAM_MAINTENANCE.md), and record findings and
   pending work in the [review log](docs/UPSTREAM_REVIEW_LOG.md).
2. Prepare a release branch from updated `master`. Move the appropriate Unreleased
   changelog entries into a dated version section and update both `package.json`
   and `package-lock.json` (for example, `npm version patch --no-git-tag-version`).
3. Run the checks above and review the package contents. Before merging the
   release PR, test `npm pack --ignore-scripts` output in an isolated checkout of
   [plan-visualizer](https://github.com/NGA-TRAN/plan-visualizer). Establish the
   baseline with `npm ci`, then install the tarball with `npm install --no-save
   /absolute/path/to/plan-viz-X.Y.Z.tgz`. Verify only `plan-viz` changed. Follow
   the [app checks](https://github.com/NGA-TRAN/plan-visualizer/blob/master/CONTRIBUTING.md#automated-browser-checks)
   on the Pages build. Compare all sample scenes in Normal, Labels and heatmap
   against the baseline, including geometry, bindings and reported metrics.
   Exercise the changed input in the browser. Record the app revision, checks
   and any approved differences in the release PR. Do not commit a local
   tarball dependency to the app.
4. Fetch the merged release commit and create its matching tag. Push that exact
   tag, for example `git tag vX.Y.Z <release-commit>` followed by
   `git push origin vX.Y.Z`.
5. Check the publish workflow result. It verifies that the tag version matches
   `package.json`, runs tests/build, and publishes to npm.
6. Create a GitHub Release for that existing tag using the version's reviewed
   changelog notes, and mark it as the latest stable release. For example:
   `gh release create vX.Y.Z --verify-tag --latest --title vX.Y.Z --notes-file <release-notes-file>`.
   Publishing to npm and pushing a tag do not create this entry automatically.
   Verify both npm's latest package version and GitHub's latest Release entry.

The current workflow grants `id-token: write` and uses npm trusted publishing;
it does not configure an `NPM_TOKEN` secret. The npm package's trusted publisher
must match this repository and workflow. Keep this guide aligned with the
checked-in workflow when changing release authentication.
