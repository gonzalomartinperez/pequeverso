---
name: prepare-delivery
description: "Use when preparing a release of pequeverso.com (version bump, changelog, the develop to main release PR) and verifying it after Hostinger publishes the merge, with the rollback path. Not for authorizing a release or a hotfix: each one needs the owner's explicit approval."
allowed-tools: Read, Grep, Glob, Bash
metadata:
  owner: gonzalomartinperez
  last-reviewed: "2026-12-08"
  version: "1.1.0"
---

# Release and verify

Hostinger builds and publishes every merge to `main` by itself (`docs/deployment.md`). The release
therefore ends at the merge: what you can still do is check before it and verify after it. The catalog
name `verify-release` (`docs/master-plan/skills.md`) is this skill under its original name.

## Checklist

- [ ] `develop` is green and up to date with `main`; read CI with `gh pr checks`, not by guessing.
- [ ] Release PR on `develop`: `package.json` `version` bumped (single source) and the
  `## [Unreleased]` entries of `CHANGELOG.md` moved under `## [X.Y.Z] - YYYY-MM-DD`
  (`docs/deployment.md`, ADR-0018). It runs the full CI like any change.
- [ ] Launch gates, because the main autodeploy does not apply them: `npm run check:placeholders:strict`
  and `npm run check:media -- --strict` pass; the publishable build keeps the assistant disabled
  (`npm run check:assistant-disabled`).
- [ ] Release PR `develop` to `main`, merge commit, only with the owner's approval for that release and
  only when `gh pr checks --watch` ends green (never `--admin`, never chain the merge after `;`).
- [ ] After the merge: `release.yml` creates the tag `vX.Y.Z` and the GitHub Release from the changelog;
  `post-deploy-verify.yml` waits until `https://pequeverso.com/build-info.json` reports the merged
  commit, then runs the smoke, header and `PW_SET=prod` checks. An HTTP 200 alone proves nothing.
- [ ] Then the curl matrix in `docs/deployment.md`, Search Console (`docs/migration.md`) and the
  Hotmart checklist in `docs/how-to/verify-hotmart-checkout.md` (no fake purchase).

## Verify, fix, re-verify

If `build-info.json` never reaches the commit, the Hostinger build failed and the site keeps serving the
previous build: read the build log in hPanel and fix forward on `develop`. After any fix re-run
`gh run view` for `post-deploy-verify` and compare the revision with `git rev-parse origin/main`.

## Rollback

Revert the merge on `develop` through a normal PR (`docs/how-to/roll-back-a-pull-request.md`) and ship
it as the next release. A hotfix straight to `main` needs the owner's explicit OK and is merged back into
`develop`. A CSP problem is rolled back without a git change: `CSP_MODE=report-only` in hPanel and a
redeploy (ADR-0014). `deploy.yml` stays a manual workflow for a tag or commit; it is not part of the
normal release path while hPanel is connected to `main`.

## Output template

```
Release: vX.Y.Z  PR: <url>  Merge commit: <sha>
Gates: placeholders <pass|fail>, media strict <pass|fail>, assistant disabled <pass|fail>
Live: build-info sha <sha> matches <yes|no>; post-deploy-verify <run url> <pass|fail>
Not verified: <list, e.g. real Hotmart purchase, field Core Web Vitals>
```

## Limits

- A procedure, never an authorization: each release to `main` and each hotfix needs the owner's
  explicit approval for that one. Never push to `main` directly, never bypass rulesets or environment
  approvals.
