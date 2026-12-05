# Architecture decision records

One file per decision, `ADR-NNNN-title.md`, with stable paths. A superseding ADR links the
superseded one and the superseded one links back. `tests/unit/adr-index.test.ts` keeps this index
complete (every ADR listed once, title and status word matching) and checks that backticked
repository paths in non-superseded ADRs exist or the ADR carries a `Path note`. Numbers need not be
contiguous (ADR-0018 follows the numbering of the ecosystem plan). ADR-0013 (conversion page
architecture and CTA rhythm) is reserved for the M5 conversion-page rebuild and is written when that
work lands (`docs/master-plan/target-state.md` section 7); its number is intentionally unused.

| ADR | Title | Status |
|---|---|---|
| [ADR-0001](ADR-0001-hosting-target.md) | Hosting target: static export on a Hostinger website, Node app as fallback | superseded by ADR-0010 |
| [ADR-0002](ADR-0002-product-registry.md) | Product registry with per-product routes | accepted |
| [ADR-0003](ADR-0003-tracking-adapters.md) | Tracking adapters behind consent | accepted |
| [ADR-0004](ADR-0004-ci-topology.md) | CI topology: one build per pull request, verification on main | accepted |
| [ADR-0005](ADR-0005-conversions-api-relay.md) | Meta Conversions API relay inside our own Node server | accepted |
| [ADR-0006](ADR-0006-shadcn-tailwind-design-system.md) | Tailwind CSS v4 + shadcn/ui (Base UI) design system | accepted |
| [ADR-0007](ADR-0007-typescript-everywhere.md) | TypeScript everywhere, strictest flags, TypeScript 7 | accepted |
| [ADR-0008](ADR-0008-native-assistant.md) | Native shopping assistant, disabled by default, on a separate API origin | accepted |
| [ADR-0009](ADR-0009-common-site-module-spine.md) | Common public-site module spine | accepted |
| [ADR-0010](ADR-0010-standalone-production-target.md) | Production target is the Hostinger Node.js Web App (standalone) | accepted |
| [ADR-0011](ADR-0011-prior-opt-in-consent.md) | Prior opt-in consent for marketing measurement | accepted |
| [ADR-0012](ADR-0012-design-tokens-dtcg.md) | Design tokens in DTCG with a generated theme; dark-ready, light-only | accepted |
| [ADR-0014](ADR-0014-csp-enforcement.md) | Enforce the Content-Security-Policy, keeping inline scripts for now | accepted |
| [ADR-0015](ADR-0015-mutation-tooling.md) | Mutation testing with StrykerJS on node:test (E7 spike outcome) | accepted |
| [ADR-0016](ADR-0016-consent-feature-module.md) | Consent is its own feature module, a leaf that tracking and site analytics consume | accepted |
| [ADR-0017](ADR-0017-static-starfield-on-phones.md) | Static starfield on phones; WebGL scene only on fine pointers after first interaction | accepted |
| [ADR-0018](ADR-0018-release-automation-version-pr.md) | Release automation by version-bump PR and a tagging workflow | accepted |
| [ADR-0019](ADR-0019-bundle-rebaseline.md) | Re-baseline the bundle ceilings to the nightly environment | accepted |
