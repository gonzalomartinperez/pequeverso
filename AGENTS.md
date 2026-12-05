# Agent guide — pequeverso

Public repository for the Pequeverso commercial website (Next.js 16 App Router; production is
the Hostinger Node.js Web App building `main` with `output: "standalone"`, ADR-0010; Hotmart
checkout). Engineering language is English; customer-facing copy is neutral
Spanish. Read this file first, then the doc that matches your task.

## Start here

| Task | Read |
|---|---|
| Understand the system | `docs/reference/architecture.md` |
| Physical source moves | `docs/decisions/ADR-0009-common-site-module-spine.md`; reconcile every consumer before moving |
| Run, build, test locally | `docs/development.md` |
| Change copy, prices, product facts | `docs/reference/content-model.md` (and `config/commerce.ts`) |
| Visual work | `docs/design-system.md` |
| Images, video, fonts | `docs/how-to/update-media.md` |
| Events, pixel, consent | `docs/tracking.md` |
| Legal/support pages | `docs/legal-checklist.md` |
| Release or deploy | `docs/deployment.md` |
| URL changes, redirects, cutover | `docs/migration.md` |
| Affiliate redirects (`/<slug>/` → affiliate link from an env variable) | `docs/reference/affiliates.md` |
| Hotmart funnel (checkout, widget, dashboard changes, E2E checklist) | `docs/how-to/verify-hotmart-checkout.md` |
| Native shopping assistant (disabled by default) | `docs/explanation/assistant.md`, ADR-0008 |
| Code style, setup, skills validation | `CONTRIBUTING.md` (Google TS style adaptations); skills: `.agents/skills/*/SKILL.md` (canonical), `.claude/skills/<name>` relative symlinks to it, `npm run check:skills` |

## Non-negotiables

- **Hotmart owns payment, delivery and refunds.** The principal CTA opens the configured checkout;
  upsell/downsell decisions belong to the Hotmart sales-funnel widget (one `#hotmart-sales-funnel`
  container per page, never a direct checkout link for post-purchase offers). The site never emits
  `InitiateCheckout` or `Purchase`. A thank-you URL is not proof of payment; never expose files.
- **Business facts are configuration, not copy.** Prices, composition, guarantee period, checkout
  URL and social profiles live in `config/`. Do not invent testimonials, results, guarantees or claims.
- **One build target: the Node standalone server** (ADR-0010; the static export was retired at
  M4-2). Keep pages statically prerendered: no `proxy.ts`, no request-time APIs, no runtime image
  optimization. Redirects and headers only in `config/edge-rules.json` (attached by `config/next.ts`).
- **Media enters the repo only through `tools/media` with a `media/manifest.json` record** (source
  path outside the repo, provenance, rights, export parameters). Never commit originals, product
  PDFs, backups or anything with unresolved rights. Budget: 5 MB per file, 25 MB total.
- **Accessibility and performance are acceptance criteria**, not polish: WCAG 2.2 AA (contrast,
  focus, 24 px targets, reduced motion, captions/text alternatives), CLS ≤ 0.1, LCP ≤ 2.5 s (lab).
- **Deployment values live only in environment variables.** The repository ships no inline
  origin, checkout URL, pixel id or token: `NEXT_PUBLIC_SITE_URL` and the checkout URL are
  required at build time (`tools/check-env.ts`; copy `.env.example` to `.env.local` locally),
  optional integrations are no-ops when their variable is empty. The Meta Pixel runs when its id is
  set and the cookie banner withdraws it.
- **TypeScript first.** Every file we write is TypeScript under the strict tsconfig (TypeScript 7,
  `exactOptionalPropertyTypes`, `erasableSyntaxOnly`); scripts, server code and unit tests run as
  `node file.ts` (erasable syntax, `.ts` import extensions, `import type`). The only JavaScript is
  the one-line `next.config.mjs` re-export of `config/next.ts` (ADR-0007).
- **The native assistant stays disabled.** `NEXT_PUBLIC_ASSISTANT_ENABLED` is unset/`false` in every
  publishable build; enabling it needs the owner's explicit authorization and a rebuild. Enabled
  builds (`npm run test:browser:assistant`, `out-assistant-fixture/`) are verification artifacts only;
  `npm run check:assistant-disabled` must pass on anything that ships. The assistant is advisory:
  no checkout, payment, cart or tracking features (`docs/explanation/assistant.md`).
- **Placeholders `[[LIKE_THIS]]` are allowed in legal copy until the owner supplies the details**;
  the deploy workflow refuses to ship them.

## Workflow

- Branches: `develop` is the integration branch (default); `main` is production. Since
  2026-10-13 Hostinger (Node.js Web App, standalone) is connected to `main` and builds and
  publishes every merge on its own; `HOSTINGER_MAIN_AUTODEPLOY_ENABLED=true` runs the
  post-deploy verification. Check `https://pequeverso.com/build-info.json` for the merged SHA.
  Work on `type/kebab-case` (`feat|fix|chore|docs|refactor|perf|test|ci|build|revert`)
  → PR into `develop`, merged with a **merge commit** (never squash: the first-parent history of
  `develop` is merge commits only; the rulesets still allow squash, so this holds by working
  agreement, with a Conventional Commit PR title). A release is a PR `develop` → `main` merged with a **merge commit**
  (keeps the shared history, so the next release merges cleanly). Hotfix: `fix/…` → PR into `main`,
  then a PR `main` → `develop` (merge commit). Both branches are protected rulesets (required
  checks `ci` + `ci-gate`; branch names and PR titles follow the flow by working agreement, with no workflow enforcing it). Conventional Commits with a body that states what was verified
  and what was not.
- Before opening a PR: `npm run check` and the relevant `npm run test:browser` projects. Browser
  gates run against the assembled site: `npm run build:site` first.
- One owner per lockfile change; dependency updates are their own PR.
- Optional tagged publication uses `vX.Y.Z` manually through the `Deploy` workflow with environment
  approval; it builds the standalone server, promotes the commit to the `release` branch and
  verifies the deployed commit, not just an HTTP 200.

## Physical module ownership

The common public-site spine is `src/{app,views,shell,features,shared}`. Framework routes and
statically analyzed Next exports stay in `app`; page composition belongs in `views`; navigation
and the existing page shell belong in `shell`. Product capabilities retain their actual layers
under `features`; reused primitives and presentation use named `shared` capabilities. Business
configuration, reviewed copy, wire snapshots, media provenance and repository CLI remain owned
by root `config`, `content`, `contracts`, `media` and `tools` respectively. Browser checks and
baseline assets live in `tests/browser`. Do not create empty layers or copy another product's identity.

Before a move, reconcile ADR-0009, the exact-source consumer map, imports/aliases, generators,
CI, tests, active docs and skill pointers. Preserve DOM, copy, styles/media/contract bytes, URLs,
component mount/cleanup lifetimes, tracking/consent/checkout and disabled-assistant gates.
No forwarding barrels, duplicated implementation, changed deadlines/retries/budgets or new authority
follow from a relocation. Historical receipts, copied contract provenance and scanner fingerprints
retain their original source attribution. The public-site pair keeps one canonical procedure in `.agents/skills/<name>/SKILL.md` and
a relative directory symlink `.claude/skills/<name>` -> `../../.agents/skills/<name>`.
Do not duplicate the procedure or infer API/backoffice discovery changes from this site convention.

## Boundaries

This repository does not contain, and must not import, private business knowledge, media masters,
WordPress backups, credentials or customer data. Sources for facts are cited in `docs/reference/content-model.md`.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Master plan (2026-11)

The excellence refactor is planned in [`docs/master-plan/`](docs/master-plan/README.md). Before
acting on anything it covers, read
[`docs/master-plan/owner-decisions.md`](docs/master-plan/owner-decisions.md) (binding owner
decisions) and, to continue the work from any session,
[`docs/master-plan/RESUME.md`](docs/master-plan/RESUME.md).
