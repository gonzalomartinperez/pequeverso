# Development

## Requirements

- Node 24.22.0 LTS (`.nvmrc`; `engines` allows 22.18+, the first release that runs `.ts` files without a flag). `nvm use` on macOS/Linux, `nvm use $(cat .nvmrc)` on Windows nvm.
- npm bundled with Node. `.npmrc` enforces exact versions, engine checks and **no lifecycle scripts**.
- No system ffmpeg/ImageMagick needed: media outputs are committed; the pipeline in `tools/media` is
  optional and has its own `package.json` (it allows install scripts for `ffmpeg-static`).

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Next dev server (Turbopack) |
| `npm run build` | `build-info.json` → `next build --webpack` (the standalone production server, ADR-0010) → the disabled-by-default checks; `npm run build:site` also assembles the deployable `site/` (`tools/ci/assemble-site.ts`, fails if `site/` exists) |
| `npm start` | Runs the standalone server (`.next/standalone`, or `SITE_DIR=site` for an assembled site); it serves `/api/meta/events/` (`META_CAPI_ACCESS_TOKEN=… npm start` to enable the relay locally) |
| `npm run lint` / `lint:fix` / `format` | Biome |
| `npm run typecheck` | `next typegen` + `tsc --noEmit` (TypeScript 7) + `tsc -p tsconfig.node.json` (Node-run files under `nodenext`) |
| `npm run typecheck:media` | `tools/media` project (after `npm ci --prefix tools/media --ignore-scripts`) |
| `npm test` | Unit tests (`node --test`, TypeScript via Node type stripping) |
| `npm run test:mutation` / `test:mutation:incremental` | StrykerJS (`tap-runner` on `node:test`) over the scoped pure modules in `stryker.config.json`: full run (weekly) or incremental (PR); reports in `reports/mutation/` (gitignored); `-- --mutate <files>` narrows it, `node tools/ci/mutation-scope.ts origin/develop` lists the changed scoped files (ADR-0015) |
| `npm run test:property:nightly` | fast-check suites in `tests/unit/property/` at 1000 runs (PR runs 100 inside `npm test`); a failure prints its seed: reproduce with `FC_SEED=<seed> FC_NUM_RUNS=<n>` |
| `npm run test:browser` | Playwright against the assembled `site/` served by `tools/serve-site.ts` (`npm run build:site` first; `SITE_DIR=<dir>` picks another) |
| `npm run check` | Lint, types, unit tests, production knip, site build and media/render/bundle gates; CI also runs skills, media types, production audit, workflow/security scans, parity, browser and fixture-assistant jobs |
| `npm run check:media` | Media budget and manifest provenance |
| `npm run check:placeholders[:strict]` | Report / fail on `[[PLACEHOLDER]]` tokens |
| `npm run check:skills` | Skill catalog: frontmatter and `metadata`, body at most 120 lines, `evals/triggers.json` and `evals/evals.json` structure, symlinks, review age (warns after 180 days) |
| `npm run lhci` | Lighthouse CI on the assembled `site/` (`SITE_DIR`; 3 runs, mobile) then the strict ratchet assertion `node tools/lhci-assert.ts ratchets/lighthouse-lab.json`; `npm run lhci:production-config` builds the fake-pixel `site-lhci/` first (see Lighthouse lanes) |
| `node tools/ci/diff-coverage.ts [--lcov coverage/lcov.info] [--base origin/develop] [--min 85]` | Diff coverage (M2-5): share of changed code lines that the unit tests run, from `git diff --unified=0 <base>...HEAD` and node's lcov (`DA` records; node reports every line, so blank and comment-only lines are dropped by a source-text check). Counted: files in the lcov report, plus every added line of a `tools/`, `src/` or `config/` `.ts` file that no test loaded (listed as "not measured", counts as uncovered). `.tsx` files count only when the lcov lists them (components most tests never load are not penalized; Playwright covers them), and tests, `.d.ts`, generated files, docs and JSON are out of scope. Floor 85 % from `ratchets/diff-coverage.json`; exit 1 below it or when the lcov has no records; 100 % with a "nothing measured" notice when no counted line changed. `npm run test:coverage` writes `coverage/lcov.info` (the `quality` job runs it, then this tool on pull requests) |
| `npm run scorecard -- --inputs <dir> --out scorecard.json` | Compares measurements (`<dir>/coverage/lcov.info`, `<dir>/bundle.json` from `node tools/check-bundle-budget.ts --json`, `<dir>/.lighthouseci`, repo size from `git ls-files`) with `ratchets/*.json`; missing inputs are `missing`, a regression exits 1; `--need coverage,bundle,repo-size` also fails on incomplete inputs. Runs nightly (`scorecard` job, artifact `scorecard`, 30 days) |
| `npm run build:design-gallery` / `test:browser:design-gallery` | Verification site WITH the `/_design` state gallery in `site-design-gallery/` (unpublishable), and its light Playwright spec; see `docs/design-system.md` |
| `npm run check:design-gallery-disabled` | Fails when the standalone `.next` output (or a directory you pass) contains the gallery route, directory, chunk or marker; `npm run build` runs it with `--allow-enabled` |

## Skill activation evals (local)

CI only validates the eval banks structurally (OD-79: no paid model calls in CI). To measure
activation of a changed skill, on your machine: run every query of `evals/triggers.json` three times
in a clean session, record whether the skill activated, count a query as triggered when at least
half of its runs did (positives should pass, near-miss negatives should not), and compute precision
and recall on the `validation` split only. A skill change should not merge if validation accuracy
drops by more than 10 points or the output delta in `evals/evals.json` (with versus without the
skill) turns negative. The scoring script comes with the engineering-standards eval tooling.

## Environment

Copy `.env.example` to `.env.local` before the first build (`cp .env.example .env.local`).
`NEXT_PUBLIC_*` values are inlined at build time; `tools/check-env.ts` refuses to build without
`NEXT_PUBLIC_SITE_URL` and a checkout URL, and the repository carries no inline defaults for them.
With the optional variables empty no pixel is injected and the Conversions API relay answers `204`.

## Lighthouse lanes (M2-1)

- **PR (`performance` job)**: `lighthouserc.json` runs Lighthouse mobile, 3 runs per URL (12 runs; sized
  for the 15 minute job, drop to 2 if it gets close), on the production-config export (fake pixel id
  `1234567890123456`, fake `TEST0000000` offer, real third-party hosts) for home, kit,
  `/imprime-y-juega/` (upsell) and the kit thanks page.
  - `tools/lhci-assert.ts` asserts at `error` level the median of the runs for performance, LCP, TBT,
    CLS and first-party script transfer KB (`js-kb`, same-origin scripts) against `ratchets/lighthouse-lab.json` (the only copy of those
    thresholds). It is strict: every key must be checked, a route with fewer runs than expected, a
    `runtimeError` run or a missing or non-finite value fails, and an unknown metric in a key throws.
    The ratchet may only tighten (`tests/unit/ratchets.test.ts`). `third-party-js-kb` (Meta, the Hotmart
    funnel; it varies between runs) is recorded and reported at WARN, never failing; revisit in M3-3.
    The step prints a route | metric | median | limit | status table. Starting values come from CI run
    43592256267.
  - lhci itself asserts accessibility at `error`; best-practices, SEO and the image (1.1 MB) and total
    (1.5 MB) byte budgets stay at `warn` (home and kit only).
- **No events reach Meta**: `connect.facebook.net` loads, so `fbevents.js` counts toward TBT and JS KB,
  but every `*.facebook.com` request is blocked (`blockedUrlPatterns`), which includes the `/tr` pixel
  ping, and the CAPI relay answers `204` in CI (no token).
- **Nightly live (`lighthouse-live` job)**: `lighthouserc.live.json` measures `https://pequeverso.com/`
  and `/grafismo-fonetico/` (5 runs, mobile, read-only), writes the manifest with `lhci upload`, and
  compares the median with `ratchets/lighthouse.json` (live values, 2 of its 5 routes, hence
  `--allow-missing-paths`) with 15% tolerance. It blocks `connect.facebook.net`, `*.facebook.com`
  and `pequeverso.com/api/*` so neither the browser nor the production CAPI relay can forward a
  PageView to Meta (consequence: Meta's script cost is not in the live numbers; the PR lane measures
  it). Run it only in CI. Reports go to the `lighthouse-live` artifact.
- **Local run** (one command; the measurement lane for M3 before/after numbers):
  `npm run lhci:production-config` builds the fake-pixel site into the gitignored, unpublishable
  `site-lhci/` (`tools/build-lhci.ts`; `site/` and `.next/` are untouched), serves it and runs
  `npm run lhci`. It needs a Chrome (`CHROME_PATH`, for example the Playwright Chromium). Use
  `npm run build:lhci` then `SITE_DIR=site-lhci npx lhci autorun --collect.numberOfRuns=1` for a quick
  pass.
- **Tightening**: after the first CI runs on develop, download the `.lighthouseci` artifact and run
  `node tools/lhci-assert.ts ratchets/lighthouse-lab.json --suggest > /tmp/lab.json`; it prints the
  ratchet with 10% headroom (at least 0.25 s, 5 KB or 5 points), never looser than today. `--dir` accepts a
  downloaded artifact. Review and copy it over the file.

## Conventions

- Server Components by default; `"use client"` only at leaves that need the browser.
- Copy in `content/es/*.ts` (typed objects), facts in `config/*.ts`; Tailwind utilities use tokens
  from `src/app/globals.css`. Custom geometry lives in plain `pv-*` stylesheets next to the component (page wall, playground); the assistant keeps the only CSS Module.
- TypeScript for every new file (ADR-0007). Scripts, server code, unit tests and anything they
  import run under Node's type stripping: erasable syntax only (no `enum`, runtime `namespace`
  or parameter properties), `import type` for types, relative imports with the `.ts` extension,
  no `paths` aliases for values. Run them with `node tools/x.ts`; no tsx/ts-node.
- Path aliases: `@/…` → `src`, `@config/…`, `@content/…`, `@server/…` for bundled code. Pure
  libraries that unit tests import use relative `.ts` imports so Node can run them directly.
- Optional props that receive forwarded values (`className={styles.x}`) are typed
  `prop?: T | undefined` (`exactOptionalPropertyTypes`).
- Every media file referenced from the UI must exist in `media/manifest.json` (CI fails otherwise).
- Tests: add a Playwright spec for behaviours (offer modes, CTA params, widget lifecycle, a11y) and
  a unit test for pure logic (params, edge rules, content invariants).

## Playwright locally

The locked test runner is Playwright **1.64.1** (Chromium, Firefox and WebKit);
install browsers through this checkout's CLI after `npm ci`. Device descriptors now
propagate their screen size in Playwright 1.64; the existing viewport/device and
accessibility assertions remain authoritative. A browser upgrade does not authorize
automatic screenshot replacement or changed comparison thresholds.

For concurrent worktrees on a shared workstation, use a task-owned
`PLAYWRIGHT_BROWSERS_PATH` consistently for installation and execution, or set
`PLAYWRIGHT_SKIP_BROWSER_GC=1` when installing. Never uninstall another task's
browsers. CI's browser cache is keyed by the locked Playwright version, so the
first run after this update is a cold cache. See the official
[browser management guide](https://playwright.dev/docs/browsers#stale-browser-removal).

```bash
npm run build
npx playwright install --with-deps chromium firefox webkit
npm run test:browser -- --project=chromium-390 --project=chromium-1440
npm run test:browser -- tests/browser/text-zoom.spec.ts --project=chromium-390 --project=firefox-390 --project=webkit-390
```

Projects: `chromium-1440`, `chromium-768`, `chromium-390`, `reduced-motion`, plus targeted text-zoom
`firefox-390` and `webkit-390` (PR set: the three engine-sensitive specs in full plus every test tagged
`@xengine`: hub doors, kit door, kit CTA href to the Hotmart origin, FAQ toggle, age selector, consent banner
and notice; the age selector skips itself on WebKit), and `iphone-15` (iPhone 15, WebKit, PR set): it runs only the
tests tagged `@journey` (`{ tag: "@journey" }` on the core journeys: hub door to kit, checkout links and
intent, upsell widget, consent, legal, 404, playground, gallery and age selector; the gallery and
age-selector tests skip on WebKit, so in the PR set they run on Chromium only). Tag a new core
journey there; do not widen the iPhone project to whole specs. Quarantine a WebKit-only failure with
`@quarantine` in the title plus an issue reference, fix or delete within 7 days (testing.md flake policy);
`PW_SET=nightly` uses `chromium-<w>` / `webkit-<w>` at 1440/1280/1024/768/430/390/360 plus the
full functional set on `iphone-15` and `pixel-7` (Chromium);
`PW_SET=visual` uses `visual-chromium-390` / `visual-chromium-1440` for reference comparisons.

Journey coverage (testing.md, "User journeys"): the sample download has no tagged test yet (the FAQ toggle is
tagged in `faq.spec.ts`). The consent-banner journey runs only in builds with a pixel id (CI sets `E2E_EXPECT_CONSENT=1`;
locally it skips). The nightly browser job has a 45-minute timeout over eight shards; after the
`iphone-15` and `pixel-7` profiles joined, check its duration on the first nightlies.

`interaction.spec.ts` (M2-2) measures frame time (rAF p95 and long-frame share per phase: idle hero, scrolling,
wall on screen), Long Animation Frames, and an INP proxy (the longest interaction event duration,
Event Timing with a 16 ms threshold) on `/` and `/grafismo-fonetico/` in `chromium-390` (4x CPU
slowdown, first-party requests only), and asserts in `reduced-motion` that nothing animates
continuously. Ceilings are in `ratchets/interaction.json` (`mode: warn`): through its `expires` date
inclusive a breach is an annotation plus a console line, and from 00:00 UTC the next day it fails
(`ratchetPhase`). The values are provisional placeholders: before `expires`, calibrate them from
real CI runs and set `calibrated: true`; `tests/unit/ratchets.test.ts` fails after `expires`
otherwise. A starved sample (fewer than 10 frames) always fails. The spec writes
`test-results/interaction-measurements/` (part of the CI evidence artifact). Each route is sampled in 3 fresh page loads (`INTERACTION_ROUNDS`) and every metric keeps its best round: shared CI runners add CPU bursts unrelated to the page, and a real regression raises all rounds. Tighten, never loosen. `node tools/interaction-suggest.ts ratchets/interaction.json <run-dir>...` (at least 3 distinct run directories, each a CI run's `interaction-measurements/`) proposes tighter ceilings (worst value plus 25% headroom, never above the current one) and sets `calibrated: true`; review it and commit it over the file.

### Visual baselines

`visual.spec.ts` compares regions (hero, buy box, footer, ...), not full pages, with
`maxDiffPixelRatio` 0.01, animations disabled and fonts ready. Baselines are only valid when made in
the pinned image, whose tag equals the installed Playwright version (the nightly `visual` job runs in
it too; `tests/unit/visual-image.test.ts` keeps the two in step). Regenerate after a deliberate
visual change, from the repository root with a fresh assembled site in `site/` (remove the old `site/` first):

```bash
npm run build:site
docker run --rm --ipc=host --user "$(id -u):$(id -g)" -v "$PWD:$PWD" -w "$PWD" -e HOME=/tmp -e PW_SET=visual \
  mcr.microsoft.com/playwright:v1.64.1-noble@sha256:2f05f8a734509a7b3f26a912639488ee08f58a7b292d14d62271bcff9038768f \
  npx playwright test --update-snapshots
```

The image is pinned by digest (`docker inspect --format '{{index .RepoDigests 0}}' mcr.microsoft.com/playwright:v1.64.1-noble` prints it);
bump tag and digest together with Playwright.

Visual coverage today: hub (hero, closing), kit (hero, buy box, offer), upsell and downsell, thanks,
support, one legal page, 404, footer, and the header and sticky bar, at 390 and 1440. Deferred (not
in this slice): consent banner (the visual export has no pixel id, so no banner opens; needs a
pixel build), assistant-disabled state, state gallery, and a reduced-motion variant pair.

Review the changed PNGs, and keep `ratchets/repo-size.json` from rising (`git ls-files -z | xargs -0 stat -c %s`).
