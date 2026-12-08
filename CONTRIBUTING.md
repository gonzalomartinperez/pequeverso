# Contributing

Read `AGENTS.md` first (non-negotiables, branch flow), then the doc for your task. This file
covers how code is written and checked; it does not repeat the commerce rules.
Participation follows the [Code of Conduct](CODE_OF_CONDUCT.md); questions go through
[SUPPORT.md](SUPPORT.md) and vulnerabilities through [SECURITY.md](SECURITY.md).

## Setup and checks

```sh
nvm use && npm ci
cp .env.example .env.local        # fake checkout URL; the assistant stays disabled
npm run check                     # lint, types, unit, knip, site build + budgets, rendered HTML
npm run test:browser              # Playwright PR set against site/ (npm run build:site first; install: npx playwright install --with-deps)
```

The assistant suite (`npm run test:browser:assistant`) needs a local checkout of
`pequeverso-assistant-api` at the revision in `tests/assistant/api-revision`; see
`docs/explanation/assistant.md`. It never uses a real key.

## TypeScript style

We follow the [Google TypeScript Style Guide](https://google.github.io/styleguide/tsguide.html)
for readability, adapted to Next.js, React and this repository's tooling. Biome enforces the
mechanical parts; the rest is review.

| Google guide | Here |
|---|---|
| Named exports, no default exports | Same, **except** where Next.js requires a default export (`page.tsx`, `layout.tsx`, `error.tsx`, `not-found.tsx`, metadata routes, `config/next.ts`) |
| `lowerCamelCase` file names | **kebab-case** file names (`cta-button.tsx`), matching the design system's `data-slot` names and the Next.js route convention |
| `interface` for object shapes | `type` for props and unions (discriminated unions model states, e.g. the assistant's `Phase`); `interface` only when extension is the point |
| No `any`; narrow `unknown` | Same; payloads from the network are `unknown` until a runtime validator narrows them (adapters only) |
| Optional fields | `exactOptionalPropertyTypes` is on: forwarded optional props declare `| undefined` explicitly |
| Enums | Avoided: `erasableSyntaxOnly` is on (Node runs `.ts` by type stripping). Use `as const` objects and string unions |
| JSDoc on exported API | Concise JSDoc on exported symbols that are not obvious from their type; no narrative comments |
| Classes for stateful objects | Closures and plain functions (the assistant controller is a closure-based external store); React components are functions |
| Imports | `import type` for types; `.ts` extensions in files Node runs directly (`tools/`, `server/`, unit tests); `@/` alias inside `src/` |
| Formatting | Biome (2-space indent, 100 columns, double quotes), not clang-format; mechanical reformat commits go in `.git-blame-ignore-revs` |

## Architecture boundaries

- Server Components by default; client islands only where the browser is required.
- Feature folders split pure `domain/`, framework-free `application/`, `adapters/` (HTTP,
  storage, validation) and `presentation/` (React); composition happens at the entry. The
  assistant's boundaries are checked by `tests/unit/assistant/boundaries.test.ts`.
- Business facts come from `config/` and `config/products`, never from component copy.
- No new dependency for something the platform or an existing dependency already does.

`npm run test:architecture` runs the same architecture contracts included in `npm test` and
the required CI build. It parses imports as TypeScript syntax, resolves aliases and relative paths,
rejects runtime cycles and checks the complete client import graph. Negative fixtures must prove
that forbidden dependencies fail; a passing scan of the current tree alone is insufficient.
See [architecture contracts](docs/reference/architecture-contracts.md) for ownership, review and maintenance.

## Commits and pull requests

Conventional Commits; the body says what was verified and what was not. One owner per lockfile
change; dependency updates are their own PR. PRs target `develop` (merge commit). A user-visible change
adds an entry under `## [Unreleased]` in `CHANGELOG.md`; a release is a version-bump PR
(`docs/deployment.md`, ADR-0018). Releases to `main` follow `.claude/skills/prepare-delivery/SKILL.md`
and need the owner's approval each time.

The pull request template is the standard one (byte-matched, see `docs/master-plan/standards.md` section 5), so the
site-specific review checklist lives here. Before asking for review, confirm that the change keeps these
true, or says why not:

- `npm run check` and `npm run build` (the standalone production build) pass locally or in CI.
- Keyboard, focus and reduced-motion are reviewed where the change is interactive.
- Hotmart still owns payment, delivery and refunds; no `InitiateCheckout` or `Purchase` event is emitted.
- Prices, guarantee, checkout URL and other facts come from `config/`, not from copy.
- The native assistant stays disabled (`npm run check:assistant-disabled`).
- No secrets, originals, product files or customer data are committed.

Security reports follow [SECURITY.md](SECURITY.md) (GitHub private vulnerability reporting). What the one
server endpoint (the Meta Conversions API relay) and the consent gate can leak is described in
[docs/reference/threat-model.md](docs/reference/threat-model.md); the mailbox for reports that cannot use
GitHub is the one in `public/.well-known/security.txt`.

## Agent skills

Canonical site skills live once in `.agents/skills/<name>/SKILL.md`. `.claude/skills/<name>` are
relative symlinks to the canonical `../../.agents/skills/<name>`. `npm run check:skills` (also a unit
test) validates the symlinks, frontmatter, links, scripts, limits and the absence of private paths or secrets.
A skill is a procedure, never an authorization.
