# Documentation index

Documentation follows [Diátaxis](https://diataxis.fr/): pick the quadrant that matches what you need.
Agents start with [AGENTS.md](../AGENTS.md); the repository front page is [README.md](../README.md).

## Tutorials

Learning by doing, from a fresh clone.

- [Development](development.md): install, run, build and test locally.

## How-to guides

Task recipes.

- [Run the checks](how-to/run-the-checks.md)
- [Add a product](how-to/add-a-product.md)
- [Update media](how-to/update-media.md)
- [Verify the Hotmart checkout](how-to/verify-hotmart-checkout.md)
- [Answer withdrawal requests](how-to/answer-withdrawal-requests.md)
- [Deployment and release](deployment.md)
- [Dependency updates](dependency-updates.md)
- [URL changes and cutover](migration.md)

## Reference

Facts to look up.

- [Architecture](reference/architecture.md) and [architecture contracts](reference/architecture-contracts.md); [generated diagrams](architecture/README.md)
- [Commerce configuration](reference/commerce-config.md) and [content model](reference/content-model.md)
- [CI profile](reference/ci-profile.md) and [code quality](reference/code-quality.md)
- [Health contract and service objectives](reference/slo.md) and [threat model](reference/threat-model.md)
- [Affiliates](reference/affiliates.md), [site analytics](reference/site-analytics.md), [third-party assets](reference/third-party-assets.md)
- [Design system](design-system.md) and [its spec](specs/design-system.md)
- [Tracking and consent](tracking.md), [performance](performance.md), [legal checklist](legal-checklist.md)

## Explanation

Why the system is shaped this way.

- [Native shopping assistant](explanation/assistant.md)
- [Architecture decision records](decisions/README.md): one file per decision, indexed.

## Verification evidence

Dated records of what was measured and when; they are history and are not edited to track later changes.

- Release records: [v0.1.0](verification/v0.1.0.md), [v0.2.0](verification/v0.2.0.md); assistant: [assistant.md](verification/assistant.md)
- Older evidence is archived with hashes: [ARCHIVE-2026-10](verification/ARCHIVE-2026-10.md)
- Folders by topic under [verification/](verification/): `csp`, `design`, `edge`, `perf`, `scorecard`, `seo`, `text-zoom`, `visual`.

## Master plan

[master-plan/](master-plan/README.md): roadmap, progress, owner decisions, rubrics and the scorecard.
