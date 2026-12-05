---
name: review-change
description: "Use when reviewing a pull request of pequeverso.com for commerce safety, accessibility, performance and public-repo hygiene. Not for merging, deploying or rewriting the change under review."
metadata:
  owner: gonzalomartinperez
  last-reviewed: "2026-11-14"
  version: "1.0.0"
---

# Review a change

Check, in this order, and cite file paths:

1. Commerce safety: checkout URL comes from config; `off`/`ref` never forwarded; exactly one Hotmart
   widget container on post-purchase pages; no `InitiateCheckout`/`Purchase` on the site; no invented
   claims, testimonials, guarantees, prices.
2. Public-repo hygiene: no secrets, no originals or PDFs, every `public/media` file in
   `media/manifest.json` with rights = `public-repo-approved`, budgets respected.
3. Accessibility: one `h1`, landmarks, focus visible, contrast (tokens only), 24 px targets, reduced
   motion honoured, media alternatives.
4. Performance: LCP element has priority and explicit size, everything else lazy, no layout shift from
   the widget slot or fonts, no new dependency without justification.
5. Build target: the standalone server only; edge rules only in `config/edge-rules.json` and the
   headers snapshot (`tests/unit/fixtures/headers.json`) updated when they change.
6. Assistant: stays disabled in publishable builds (`npm run check:assistant-disabled`), no tracking,
   checkout or cart features, contract pinned to a committed API revision (`docs/explanation/assistant.md`).
7. Tests: the behaviour is covered by unit or Playwright tests; CI is green; PR body states what was
   not verified.

## Limits

- Review only: report findings with file and line; do not merge, push to the author's branch or
  deploy unless separately asked.
