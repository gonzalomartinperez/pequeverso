---
name: audit-visual
description: "Use when checking how pequeverso.com looks across widths, engines and states (320 to 1920 px, Chromium, Firefox, WebKit, banner open, assistant disabled) or when deciding whether to regenerate visual baselines. Not for fixing the visual regressions it finds, redesigning pages, or accessibility and performance audits."
allowed-tools: Read, Grep, Glob, Bash
metadata:
  owner: gonzalomartinperez
  last-reviewed: "2026-12-08"
  version: "1.0.0"
---

# Audit visual

Reference images: `tests/browser/visual.spec.ts` (regions, not full pages; 390 and 1440, Chromium, reduced
motion). Method, pinned image and coverage: `docs/development.md`, section "Visual baselines". Widths and
engines: `playwright.config.ts` (`PW_SET` sets pr, nightly, visual, prod).

## Checklist

- [ ] Build what production serves: `npm run build:site` with the CI `NEXT_PUBLIC_*` values, then work
  from `site/`; say which build the screenshots came from.
- [ ] Widths: `tests/browser/responsive.spec.ts` sweeps 320 to 1920 px (no horizontal overflow, targets of
  at least 44 px); `text-zoom.spec.ts` covers 200 % text. Run them, then look at 390, 768 and 1440.
- [ ] Engines: the PR set runs Firefox and WebKit at 390 on the `@xengine` journeys and the three
  engine-sensitive specs; the nightly set runs Chromium and WebKit at seven widths.
- [ ] States: consent banner open (needs a build with a pixel id, so it is not in the visual export),
  header menu open, sticky bar, zoom dialog, 404, the assistant disabled. Say which were not captured.
- [ ] Baselines: compare with `PW_SET=visual npm run test:browser`. Regenerate only after a deliberate
  visual change, in the pinned Playwright image (host fonts drift), and review every changed PNG.
- [ ] Keep `ratchets/repo-size.json` from rising when PNGs change.

## Verify, fix, re-verify

For each difference record page, width, engine and whether it is intended. Fix in a separate step
and re-run only the failing project; then `npm run lint && npm run typecheck && npm test`. Never raise
`maxDiffPixelRatio`, never update a baseline to make a failure disappear.

## Output template

```
Build and commit: <sha>   Images inspected: <list of pages, widths, engines>
| Page | Width | Engine | Finding | Intended |
Baselines: unchanged | regenerated (<n> PNGs reviewed)   Not captured: <states and why>
```

## Limits

- Not for redesigns, token changes or copy edits, and not a substitute for the real-device Safari check.
  WebKit in Playwright is not Mobile Safari. The purchase colour (coral) is never recoloured to pass.
