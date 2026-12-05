# Code quality

## Standard

TypeScript everywhere (ADR-0007): application, scripts, server, unit/e2e tests, media tool and
Next config; files Node runs directly are erasable TypeScript executed by Node's type stripping
(`node tools/x.ts`, relative imports with `.ts`, `import type` for types). TypeScript 7 with
`strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` (optional props that receive
forwarded values declare `| undefined`), `noImplicitReturns`, `noImplicitOverride`,
`erasableSyntaxOnly`, `verbatimModuleSyntax`; unused code is Biome's job. Server Components by default and client
islands only where the browser is required; Tailwind utilities over the tokens in
`src/app/globals.css` (kebab-case files, `data-slot` roots, cva variants; custom geometry only in plain `pv-*` stylesheets, never with `@apply`, and the assistant's CSS Module is the only one; see `docs/design-system.md`); concise JSDoc on exported symbols, no narrative
comments; no dead code (knip is a gate); business facts come from `config/` and `config/products`.

## Gates

| Gate | Tool | Runs on | Blocking |
|---|---|---|---|
| Format + lint | Biome 2.5 (`biome ci --error-on-warnings`), `next`/`react` domains | PR, develop, main | yes |
| Types | TypeScript 7 `tsc`: `next typegen` + root project (app, scripts, server, unit + e2e tests) + `tsconfig.node.json` (Node-run graph under `nodenext`) + `tools/media`; `next build` re-checks through the `tsc` CLI | PR, develop, main | yes |
| Unit | `node --test`: edge rules (Next redirects and headers vs the reviewed snapshot), checkout params, commerce facts, media manifest, content invariants (retired names, outcome claims, placeholders, guarantee days, price format), design-system invariants (no `@apply` in modules, no retired style paths, kebab-case + `data-slot`, light-only, OKLCH contrast pairs), scene-budget plugin | PR, develop, main | yes |
| Dead code | `knip --production` and full `knip` (PR/main and nightly); `openssl` is a declared system binary (assistant HTTPS fixture) | PR, develop, main, nightly | yes |
| Build | standalone server assembled into `site/`; generated golden files committed | PR, develop, main | yes |
| Media | manifest record per file, ≤ 5 MB/file, total budget, `--strict` rights gate on deploy | PR, develop, main, deploy | yes |
| Bundle | gzip per route vs `config/budgets.json` (html/js/css) | PR, develop, main | yes |
| Scene | `tools/check-scene-budget.ts`: the three + gsap closure is never initial and ≤ `scene.js` (250 KB) | PR, develop, main | yes |
| Rendered HTML | `tools/check-rendered.ts`: landmarks, single visible h1, `lang`, canonical, skip link, resolvable anchors, no placeholders or retired text | PR, develop, main | yes |
| Placeholders | report on PR; `--strict` on deploy | PR / deploy | deploy |
| Dependencies | `npm audit --omit=dev --audit-level=high`; Dependabot schedules, cooldowns and native rebase remain enabled. `dependency-policy.yml` now performs read-only metadata assessment: every update requires manual review, current-head CI and a protected merge. No writer, bot approval, PAT or automatic merge. See [the manual profile](../dependency-updates.md). Frameworks, majors, security updates, Actions and base images receive explicit review. | PR, develop, main | yes |
| Workflows | `actionlint` (with shellcheck) + `zizmor` (`.github/zizmor.yml`) on every workflow and composite action | PR, develop, main | yes |
| Secrets | gitleaks v8.30.1 (digest-pinned) over the full git history via `.github/scripts/secret-scan.sh`; redacted output; fails on findings, shallow checkouts or zero commits scanned; narrow manifest-digest exception in `.github/gitleaks.toml` | PR, develop, main | yes |
| Assistant (disabled) | `check:assistant-disabled` after the standalone build in CI and Deploy (required script); CI and Deploy force `NEXT_PUBLIC_ASSISTANT_ENABLED=false` | PR, develop, main, deploy | yes |
| Assistant (enabled, fixture) | `test:browser:assistant` against the pinned public API revision in fixture mode (no key, no paid calls); only test reports and source-bound identity receipts uploaded; every native leg rebuilds its own enabled site, which is never uploaded | PR, develop, main | yes |
| Hostinger parity | `rockylinux:8` (GLIBC 2.28) container: WASM SWC fallback asserted, `npm run build`, smoke against `npm start` | PR, develop, main | yes |
| E2E | Playwright `PW_SET=pr` in four exact-identity shards: six configured projects (Firefox/WebKit 390, Chromium 390/768/1440 + reduced motion) (smoke, axe WCAG 2.2 AA, offer modes, widget lifecycle, commerce, consent, motion, navigation, responsive contract 320–1920 in the 1440 project) | PR, develop, main | yes |
| Lighthouse | LHCI on the export, 2 runs, mobile emulation; a11y ≥ 0.95 and CLS ≤ 0.1 are errors; report kept as artifact and job summary | PR, develop, main | a11y/CLS |
| Production | `post-deploy-verify`: revision match, smoke, headers, `PW_SET=prod`, informative Lighthouse | main push, deploy | yes |
| Nightly | 7 widths × Chromium/WebKit, visual region snapshots (`tests/browser/visual.spec.ts`, baselines under `tests/browser/__screenshots__` from the pinned Playwright image, regenerate with the `update_snapshots` input or `docs/development.md`), clean-clone invariant, knip, LHCI ×5, link check, bundle analysis | nightly | report |

### Development-only advisories (2026-10-05)

All open advisories are in `@lhci/cli` 0.15.1 (the latest release), a CI-only devDependency that
never reaches the site or its build output. `package.json` `overrides`, scoped to `@lhci/cli`,
pin patched versions of `tmp` (^0.2.6), `uuid` (^11.1.1), `qs` (^6.16.0) and `basic-ftp`
(^6.2.2); `ip-address` and `brace-expansion` were updated within their ranges. The overridden APIs
the tool uses (`tmp.fileSync`/`tmpNameSync`, CommonJS `uuid.v4`, `basic-ftp` `Client`) were
checked, and `lhci healthcheck` plus the Lighthouse CI job pass.

Accepted, still visible: `extract-zip` ≤ 2.0.1 (GHSA-7pqw-9j4j-h8q3, GHSA-jmr9-qjv8-65gv; no
patched version) via `lighthouse` → `puppeteer-core` → `@puppeteer/browsers`. It would only matter
when extracting a malicious archive; CI uses the runner's installed Chrome and never downloads
browsers through it. Revisit when `@lhci/cli` or `@puppeteer/browsers` ship a fix; remove the
overrides when `@lhci/cli` updates those dependencies itself. The alerts stay open (not dismissed).

### New dependency advisories reviewed on 2026-10-10

The lockfile updates `proxy-addr` to 2.0.8 (GHSA-jqcg-44mw-7w3h) and `smol-toml` to 1.9.1
(GHSA-r4xh-jqrq-34v2). Both are development-only. The former is a compatible Express parser
patch used by LHCI; the latter's minor changes (null-prototype objects, stricter TOML and a
deprecated default export) were reviewed explicitly: knip uses the named `parse` export.
Full knip and LHCI healthcheck verify the installed versions; the production audit gate remains.

`sprintf-js` through LHCI → `js-yaml` 3 → `argparse` remains affected by
GHSA-hp3w-g68c-fv3c, with no patched npm release available at review time. It handles internal
CLI formatting, is absent from the published site, and is not a runtime visitor-input parser.
It remains an open dependency risk pending upstream remediation and owner review, **not** an
extension of the owner's previously accepted `extract-zip` risk. Its alert is not dismissed.
Replacing `js-yaml` with version 4 would break LHCI's `safeLoad` calls and is not a safe override.
Do not feed untrusted configuration or format strings into these CI tools.

Lab numbers (Lighthouse) are not field numbers; real-user Core Web Vitals come from Search
Console / CrUX after launch.

## Current CI profile

[The CI profile](ci-profile.md) defines the profile map, the core job roles, the required `ci-gate` (with a temporary `ci` alias),
seven Nightly roles and source-bound OFF export transfer. Functional and native configurations
remain separate, each with six projects and four disjoint test-identity shards. No measured
speedup is claimed for this topology until hosted runs complete.

## Historical workflows and cost

Measured on `ubuntu-24.04` runners (September–October 2026, run ids in the table and commit bodies). Every job
declares `timeout-minutes`, per-job `permissions` (workflow default `permissions: {}`) and shares
`.github/actions/setup` (Node from `.nvmrc` + npm cache + `npm ci` + optional Playwright browser
cached per version). The following table records earlier job names and timings, not current
acceptance or a performance promise. Scheduled Nightly now uses the default branch, `develop`;
manual dispatch uses the selected ref. Caches created on a PR branch remain invisible to other branches.

| Workflow | Trigger | Jobs | Wall time | Billed minutes |
|---|---|---|---|---|
| `ci.yml` (pull request) | PR, `workflow_dispatch` | workflows 0:11 · secrets 0:11 · build 1:06 · hostinger 1:51 · e2e 2 shards 4:45 / 4:01 · assistant (inert until its scripts exist) 0:08 · lighthouse 2:53 · ci | 6:05 (run 37255756490; the same develop with one E2E job took 8:08, run 37255161595) | ≈ 15 |
| `ci.yml` (push to main) | push | workflows · build · hostinger · ci (e2e/lighthouse skipped) | ≈ 2:00 | ≈ 3 |
| `post-deploy-verify.yml` | push to main, `workflow_dispatch` (`sha`), called by Deploy | verify: wait for Hostinger (≈ 1–3 min after a push), smoke, headers, `PW_SET=prod`, Lighthouse | 1:10 once live (run 35536094502) | ≈ 2 |
| `nightly.yml` | 04:17 UTC, `workflow_dispatch` (`update_snapshots`) | build 0:49 · chromium 6:13 · webkit 11:04 · visual 1:57 · clean-clone 0:49 · quality 5:00 | 10:14–12:01 (runs 35535185028, 35944132257) | ≈ 26 |
| `production-daily.yml` | 09:00 UTC (06:00 Buenos Aires), `workflow_dispatch` | revision 0:03 · verify (reused post-deploy-verify) 1:10 · live checks 0:14 · report 0:07 | 1:29 (run 35944174387) | ≈ 2 |
| `deploy.yml` | manual, environment approval | release ≈ 2:00 + verify | ≈ 5:00 | ≈ 5 |

## Daily cadence

Two scheduled workflows, both reporting in their job summary:

1. **Nightly (04:17 UTC, default `develop` branch)** — the standalone site at seven widths on Chromium and WebKit
   (functional set), visual baselines, the clean-clone invariant (no pixel id → no banner, no
   cookies), full knip, Lighthouse ×5, internal link check of the assembled `site/`, bundle analysis. The Hostinger
   parity lane is not repeated here: it already gates every PR and every push to `main`. Its 14 projects remain distinct from the two six-project core configurations.
2. **Production daily (09:00 UTC, the live site)** — never builds. Reads the live sha from
   `build-info.json`, reuses `post-deploy-verify.yml` (smoke, headers, `PW_SET=prod`, informative
   Lighthouse) and runs `tools/check-live.ts`: TLS certificate ≥ 14 days, header matrix (HSTS,
   nosniff, referrer, frame, CSP, HTML `no-cache`, immutable `/_next/static`; `build-info.json`
   `no-store` as a warning), robots and sitemap, Hotmart checkout href on the landing, Conversions
   API relay probe (`POST /api/meta/events/` with `{"events":[]}`: 400 = enabled, 204 = disabled,
   308/404 = relay not deployed → fail), and every internal `href`/`src` on the sitemap pages
   (Cloudflare `/cdn-cgi/` excluded), and the health endpoint (`GET /api/health/`: 200, `ready`,
   a real revision, `no-store`; 404 is a warning until the endpoint reaches production,
   [slo.md](slo.md)). On failure one issue labelled `production` is opened (or
   commented on); the next green run closes it. Run it any time with
   `gh workflow run production-daily.yml`.

Concurrency: a newer commit on the same pull request cancels the older CI run; pushes to `main`,
nightly and deploy runs are never cancelled. Artifact retention: PR export 3 days, Playwright
reports 7 (14 nightly), Lighthouse reports 30. Lint the workflows locally with
`actionlint` and `zizmor --persona=pedantic .github/` (binaries, no npm dependency).

## Local commands

`npm run check` retains the local quality/build checks; it does not reproduce all eight browser
legs, Hostinger parity, Nightly or the artifact-transfer contract. `npm run test:browser` runs the PR set; `test:browser:nightly`,
`test:browser:visual` and `test:browser:prod` (with `E2E_BASE_URL`) select the other sets. `npm run
analyze` writes bundle reports under `.next/analyze`.

Commits follow Conventional Commits with a body that states what was verified and what was not.
