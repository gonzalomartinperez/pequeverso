# M6-C copy refresh (OD-09), 2026-12-05

Audit of the store, legal and support copy (`content/es/`, `src/views/`, `config/`) against verified
sources only: `config/` registry, `package.json`, `docs/legal-checklist.md`, `docs/tracking.md`,
ADR-0010, ADR-0011, git history.

## Audit result

| Check | Result |
|---|---|
| Old-domain references | none (`tests/unit/old-domain.test.ts` already guards every tracked file) |
| Consent copy vs ADR-0011 / `docs/tracking.md` | matches: cookies and privacy pages describe prior opt-in with Aceptar / Rechazar / Configurar and `pv_consent` for 6 months |
| Assistant | no public copy promises it; it stays disabled (`check:assistant-disabled`) |
| Accessibility statement | states a target, not a certification; consistent with the checks it cites |
| Withdrawal process | periods generated from `config/commerce.ts`; no retyped numbers |
| Invented numbers or testimonials | none; the only counts (9 PDF, 414 pages; 6 PDF, 384 pages) equal `config/products/*.ts` |
| Closed or discontinued wording | none (OD-82) |
| Voseo | none |

## Copy changes made

| File | Before | After | Source of the fact |
|---|---|---|---|
| `content/es/legal/seller.ts` (`updatedAt`, shown as "Última actualización" on aviso legal, cookies, compras y reembolsos, privacidad, términos and arrepentimiento) | `12 de octubre de 2026` | `14 de noviembre de 2026` | git history: the cookies and privacy pages (prior opt-in, `fix(m3-c4)`) and the withdrawal copy (`feat(m3-8)`) last changed on 2026-11-14 |

Guard added: `tests/unit/content-invariants.test.ts` fails on closed/discontinued wording and on
voseo in customer copy (OD-82, es-419 with tu).

## Drafts for the owner (awaiting owner approval; `gh repo edit` was not run)

Current description (read-only `gh repo view`): "Pequeverso: Next.js storefront for printable
early-literacy kits, a standalone Node server with Hotmart checkout, deployed on Hostinger."

### 1. Proposed repository description (English, like the current one)

> Pequeverso storefront: Next.js 16, React 19 and TypeScript 7 on a standalone Node server, Hotmart checkout, prior opt-in consent, WCAG 2.2 AA target. Live at pequeverso.com.

Facts: `package.json` (next 16.4.6, react 19.3.1, typescript 7.0.2, MIT), ADR-0010 (standalone
server), ADR-0011 (prior opt-in consent), `docs/legal-checklist.md` and the accessibility statement
(a target, not a certification).

### 2. Proposed topics

Current: accessibility, digital-products, ecommerce, hotmart, nextjs, react, static-site,
typescript, pequeverso.

Proposed: `accessibility`, `consent-management`, `digital-products`, `ecommerce`, `hotmart`,
`nextjs`, `nodejs`, `pequeverso`, `react`, `typescript`.

Changes: remove `static-site` (stale since ADR-0010 retired the static export at M4-2); add
`nodejs` and `consent-management`.
