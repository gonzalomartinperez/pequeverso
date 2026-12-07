# Native shopping assistant

Advisory, read-only helper that answers questions about the store's products with data from
`pequeverso-assistant-api`. It **ships disabled** and is not authorized for activation. Decision:
`docs/decisions/ADR-0008-native-assistant.md`.

## State

| Item | Status |
|---|---|
| Code in `src/features/assistant/` (domain, application, adapters, presentation, entry) | Implemented |
| Default build (`npm run build`) | Disabled and compiled out; verified by `npm run check:assistant-disabled` |
| Enabled verification build against the fixture API | Implemented: `npm run test:browser:assistant` (never publish) |
| Store connected to the deployed API, production hostname and CORS | **Not exercised** in this repository; storefront activation is not authorized. Real-model evaluation evidence belongs to the API repository. |
| Privacy-policy section for the assistant | **Not** written in `/privacidad/`: required before activation |

## Affiliate recommendations and contract 1.5

The shopping conversation covers the printable Grafismo Fonético kit and the third-party
Guía de Alimentación para Bebés. The latter is a video course recommended as an affiliate, not
another Pequeverso PDF kit. Its price, PDF count and page count are not published in the
storefront and must not be inferred from the kit. The API owns catalog facts, product-specific
policies, evidence selection and medical-advice boundaries; the storefront displays validated
metadata and never makes a separate model request.

Contract 1.5 adds optional product `kind`, `format` and `disclosure`. The validator defaults
missing metadata to the legacy core presentation, rejects malformed consumed fields and preserves
`price: null`. Affiliate cards display a visible commission disclosure, video format and a price
lookup message rather than a fabricated amount or a stale-price date. Comparisons distinguish
format and provenance as well as age and price. Resource badges still mean selected resources,
never the course's unknown composition.

Product information stays on the storefront (`/#bebe`); an explicit affiliate purchase action
uses a plain anchor to the exact configured redirect `/alimentacion-bebe/`, opens a new tab and
has `rel="sponsored noopener"` plus an accessible announcement. It does not use Next.js page
navigation, append tracking, expose the deployment hotlink, submit payment or load the destination
automatically. The same-origin URL policy additionally rejects query strings, fragments and
unregistered paths for these affiliate actions. Existing core product actions are unchanged.

Local fixture coverage is in `tests/assistant/affiliate.spec.ts`: course card and comparison,
recovery from saved history without a second generation, mobile layout and safe-link attributes.
`tests/unit/assistant/affiliate-products.test.ts` covers legacy payloads, malformed metadata and
adversarial redirect destinations. Fixture results do not establish real-provider answer quality
or the producer's live price, and enabled verification exports remain unpublishable.

## Switch

| Variable | Values | Effect |
|---|---|---|
| `NEXT_PUBLIC_ASSISTANT_ENABLED` | unset, empty, `false` | Disabled: no launcher, panel, session or API request; no assistant code in the output |
| | `true` | Enabled (requires the origin below) |
| | anything else | Build fails (`check-env`), value not printed |
| `NEXT_PUBLIC_ASSISTANT_API_ORIGIN` | bare `https://host` | API origin the browser calls (`/api/v1/...`) |
| `ASSISTANT_LOCAL_TEST_BUILD` | `true` | Allows `http://localhost` / `127.0.0.1` origins for local verification only |

`config/next.ts` always defines the switch (normalized to `"true"`/`"false"`) so the bundler can drop
the assistant code even when the variable is absent; Next only inlines `NEXT_PUBLIC_*` variables that
exist in the build environment. `npm run build` ends with the publish guard (`check-assistant-disabled`;
an explicitly enabled verification build only warns), CI runs it strictly, and
`npm run check:assistant-absent-build` rebuilds with the variable absent from a minimal environment.
`NEXT_PUBLIC_*` values are inlined at build time. Turning the assistant on or off in the static
export therefore **requires a rebuild and a release**; vps-ops cannot switch it at runtime. Stopping
the API alone leaves the launcher visible but harmless: the panel shows an offline notice with a
link to Soporte and the store keeps selling.

## API requirements for activation (cross-origin)

The store is a static site on its own origin; the API is a separate HTTPS origin. The native
Spanish response profile requires a reviewed compatible v1 API revision **at least 1.4**.

- `ALLOWED_ORIGINS` on the API lists exactly the store origin (`https://pequeverso.com`; `www`
  redirects to the apex, so it is not added). No wildcard, no `null`.
- CORS: credentials allowed; allowed headers `Content-Type`, `X-CSRF-Token`, `Idempotency-Key`;
  exposed `X-Run-ID`, `Retry-After`; preflight cached ≤ 10 min.
- Cookie: host-only `__Host-pv_assistant`, `Secure`, `HttpOnly`, `SameSite=Lax`, `Path=/`; never a
  `Domain` cookie and never `SameSite=None`. It works only while the API host is same-site with the
  store (a subdomain of `pequeverso.com`). A different registrable domain would make it a third-party
  cookie and break sessions in Safari and Firefox.
- CSRF: token from `POST /api/v1/session`, kept in memory only, sent as `X-CSRF-Token`; the API also
  checks `Origin` on every mutation.
- Proxy (vps-ops): preserve `/api` paths, do not buffer `text/event-stream`, keep idle timeouts above
  the API's 15 s heartbeat and 45 s run deadline, never cache API responses.
- Store CSP (`config/edge-rules.json`, enforced since ADR-0014) must add the approved API origin to
  `connect-src`. It is not added now because no hostname is approved.

## Behaviour

- Star-only 44 px launcher with accessible name and supplementary tooltip, bottom-right (above the mobile sticky purchase bar). Compact desktop panel: a named,
  non-modal **region**; the page stays usable. Expanded (in-page) and phone surfaces (portrait and
  landscape): **modal dialog**, background `inert`, page scroll locked, Tab contained, store motion
  held. Escape (after any open confirmation consumes it) or "Minimizar" hides the panel and returns
  focus to the launcher; the conversation and an answer in progress continue while hidden, and the
  launcher marks a new answer.
- Phones: the surface follows the VisualViewport (on-screen keyboard, pinch-zoom, a page wider
  than the screen) with safe-area padding for the composer.
- Motion: restrained panel entrance only, nothing under reduced motion. While a
  modal surface covers the page, `src/shared/motion/motion-hold.ts` pauses the WebGL scene and CSS motion
  under the page landmarks and defers a cold WebGL start; releasing it restores the visitor's own
  pause choice untouched.
- Retry and Idempotency-Key: a retry is always an explicit click. After a **failure or a
  cancellation** it sends a new key. After an **interruption** (the connection ended without a
  terminal event) it first resends the **same** key and body: if the API had completed and stored
  the answer, it replays it without a new model call or cost; if that run ended failed or
  cancelled, the API answers `409 idempotency_conflict` and the client retries once with a fresh
  key. The question bubble is never duplicated. This deliberately refines the API handoff's
  "retry with a new key" for the interrupted case (`application/assistant.ts`, `retry`).
- A streamed draft is labelled "en curso" until the API confirms the stored answer; a cut stream is
  labelled incomplete with an explicit retry. Nothing is retried automatically.
- States: `initializing`, `ready`, `submitting`, `streaming` (`stopping`), `completed`, `cancelled`,
  `failed` (always recoverable), `unavailable`, `expired` (`domain/conversation.ts#phase`).
- Stacking: an open panel sits above the cookie-consent banner, so its composer is never covered.
  The banner stays usable while the panel is compact or minimized and returns intact after an
  expanded or phone (modal) panel closes.
- Answers render as text (bold and lists only, no HTML, no auto-links). Product cards, prices (only
  with their confirmation date), resources, sources, links and follow-ups come from validated API
  fields; URLs pass `domain/links.ts` (backslashes, control characters and `//` paths are refused, so
no storefront link can become protocol-relative) (store origin, plus `consumer.hotmart.com` and
  `refund.hotmart.com` for links). Three canonical Hotmart help articles are separately authorized
  by exact URL in `config/assistant.ts`; `help.hotmart.com` is not a host permission. Article URLs
  reject alternate paths, queries, fragments, ports, parser normalization, credentials and unsafe
  characters. Existing catalog sources and their identities remain unchanged. These citations
  retain their server-owned title and add “Hotmart · procedimiento general”: platform procedures
  do not establish a product-specific guarantee, paid order, delivery status or an executed refund. Store links navigate in the same tab without reloading; external
  links open in a new tab only on click. The assistant never navigates or opens windows on its own.
- Language: the native interface is Spanish-only and has no language selector. Minimizing, resizing
  and navigation preserve history and the unsent draft without restarting the controller. Stored
  answers retain their original `lang`; previous conversation history is never translated or rewritten.
- Waiting copy is exactly "Pensando…". Message surfaces remain opaque; restrained header/control
  depth uses navy/white/gold design tokens, with opaque fallback and reduced-transparency preference
  support. No voice, tool or task actions.
- No tracking, analytics or replay. Nothing is stored in the browser except the API's HttpOnly
  cookie.

## Presentation and proportional controls

The default desktop surface is compact: at 16 px root text it is at most 408×560 px, anchored near the
bottom-right corner and leaves the store usable. Preview screenshots open this default surface;
expanded previews, if included, are explicitly labelled. Expanding remains a visitor action and
changes the surface to a modal dialog. Phones retain the viewport-aware modal layout.

The toolbar combines a 28 px brand mark, the 14 px title “Asistente de Pequeverso” and 18 px icons.
A gold "IA" chip sits beside the title and the sentence "Asistente con IA. Usa la información de la tienda." is printed under it (13 px, muted on navy, wrapping to two lines at 320 px), so the disclosure is visible at first use and also remains the panel's accessible description. The fixture test `the AI disclosure is visible on first open` asserts both at 320 and 390 px.
Every icon control retains a 44 px physical target; smaller artwork does not shrink its hit area.
Text grows and wraps when enlarged; short viewports keep scrollable header, transcript and composer
regions.

Welcome copy is concise, the greeting is not another raised landing-page card, and known opening
questions use compact natural-width chips. Abbreviations are an exact allowlist of existing
questions in assistant-local copy: the accessible name/title and the HTTP request still carry the
complete original question. Unrecognized API questions keep their full visible text. This does
not add catalog knowledge or change the contract. Product cards use a 72 px thumbnail and preserve
authorized summaries, age ranges, resources, price notes/catalog-reference date and navigation actions.

Sources appear immediately after the answer and notices, before product recommendations. The accordion
keeps its existing complete validated links; product cards, summaries, resources and actions remain
available below it without truncated summaries.

The transcript uses equal inline padding before and after messages. The 44 px latest-answer
control belongs to the header, outside the reading area; showing it cannot narrow or rewrap
messages. A presentation-only callback registers its availability and scroll action; application
state, transport and generation are unchanged. Scrolling up stops following without moving the
reader; returning to the latest answer restores following. Activating the action focuses the
transcript rather than opening a mobile keyboard. The existing icon-control tooltip, keyboard
navigation and reduced-motion scroll preference apply.

The prior 68 px permanent gutter avoided overlap but unnecessarily narrowed every answer;
the original width regression is retained in local verification evidence. Geometry regressions
now require equal inline padding, stable reader position and no two-dimensional intersection
between the header action and answer text, including at 200% text size. Native scroll anchoring
remains disabled because following and reader position are explicitly managed. No scroll action
initiates or retries a generation.

The composer retains the existing accessible “Cómo tratamos tus mensajes” link to `/privacidad/`
without a generic warning. This does not add a retention/training statement or replace the
assistant-specific privacy section required before activation.

Resource arrays are response selections, not the kit inventory. Product badges use “3 destacados”
and lists/comparisons use “Materiales destacados”, with “Selección para esta respuesta”. The
canonical product summary retains the total (for example nine PDFs); no total is inferred from
`resources.length`. Empty selections render no badge or resource list.

Reference implementation inspected read-only: `gonzalomartinperez/portfolio` commit
`246c4892276de3cf0d2ee950b8eabb8159050172`, specifically its native host and chat presentation.
The adaptation adopts proportional typography and separates icon artwork from hit-area geometry;
it retains Pequeverso fonts, colors, copy, contract and activation boundary, and imports no
portfolio identity, theme selector, history sidebar or unsupported feedback capabilities.

## Spanish-native response profile (contract v1 revision 1.4)

The composition root fixes the interface locale and the HTTP response profile to Spanish. Every
native message, including same-key interruption replay, carries `locale: "es"` and
`response_language: "es"`. The latter is the optional additive field in the pinned OpenAPI contract;
Spanish is a response policy rather than the legacy locale hint. The transport captures its
profile once, checks the session's compatible major-1 revision and refuses older, malformed or
other-major APIs before any message request. The visitor gets the safe connection-unavailable
state and may explicitly retry the connection; no generation or silent downgrade occurs.

Ordinary English input can receive a Spanish answer. Explicit requests to answer in another
language receive the API's Spanish-only local notice. These behaviors belong to the backend
policy, not an invented client translation. Existing stored answers retain their original `lang`.
The generic transport remains backward-compatible when no native profile is configured: it
negotiates legacy locale/context hints and omits `response_language`.

## Optional visitor context (contract v1 revision1.3)

The client reads the existing session `contract_revision` to negotiate optional hints: `context`
is sent only for a compatible major1 revision at least1.3. Old1.0/1.1/1.2 or malformed/unknown
revisions receive the previous body. Activation must use the reviewed compatible API artifact;
this capability hint is not authorization or a security credential.

`context` contains only `opened_path`, `current_path` and `presentation`. The first opening path
stays fixed for this mounted UI runtime across minimize, resizing and client navigation; current
path follows the eligible page and is snapshotted at submit. Reload creates a new UI runtime
while the API cookie restores conversation history. Paths are exact allowlisted public paths,
canonical with trailing slash; query, fragment, encoding, arbitrary identifiers, offers and
thank-you routes never enter context. Compact/expanded reflect actual UI modes; no standalone
assistant page or theme hint is invented. These are untrusted visitor hints, never instructions
or catalog evidence. Each request body (including locale/context) is retained for interruption
replay under the same idempotency key, even after route changes.

## Control layout and local preview

Header controls share the design system's 44 px target. Icon artwork stays at 18 px and the
Spanish-only header has no language selector. There is no storefront dark/light theme and no
unsupported theme field is sent to the API.

The new-conversation confirmation is an inline, non-modal panel row outside the scrollable
header. Its warning can scroll vertically with enlarged text, both actions wrap within the panel,
and Cancel/Escape from any panel control preserve history and return focus to the named trigger.
While deciding, the composer stays mounted but hidden (its draft is preserved) and the transcript
is inert, so a short viewport cannot leave unreachable interactive content in the Tab sequence.
Confirming first places focus on the stable panel; completion restores the composer only if the
visitor has not moved focus elsewhere. No deletion occurs
before an explicit confirmation. The welcome and messages share the full reading width; the
header shows the latest-answer action only when a reader has stopped following actual messages.

The seven idle route checks are independent tests with unchanged navigation expectations and
45-second per-test limits; failures identify a route rather than an accumulated navigation budget.

`tests/assistant/preview.spec.ts` generates six PNG previews under
`test-results-assistant/preview/` during the fixture suite: desktop launcher, welcome/chips,
answer/sources and waiting; phone welcome and answer/input. Desktop content previews use the
default compact presentation. The recipe verifies all opening chips, answer text, a source link
and the composer in the actual viewport; it scrolls the transcript without hiding product content.
The waiting preview holds the actual HTTP request before forwarding it to the fixture API; it does not claim
a model stage or percentage. This enabled export is local verification only and must never ship.

## Verification

The native fixture pins API commit `d064455593f89b2ed367e36ff1ab793e811b2070` in
`tests/assistant/api-revision`; `contracts/assistant-api/source.json` records its committed
contract manifest. The existing HTTPS harness explicitly selects `APPLICATION_STORAGE=sqlite`,
`KNOWLEDGE_BACKEND=sqlite` and `AI_PROVIDER=fixture`, with paid AI disabled and no provider key.
It exercises the current API's HTTP/session/CSRF/SSE behavior without PostgreSQL or Neo4j
services. This profile does not validate the production GraphRAG storage/retrieval stack,
real-model answers or VPS integration. An updated pin is source configuration, not a claim that
its browser suite has already passed; results belong to the exact verification run.

| Command | Proves |
|---|---|
| `npm test` | Flag parsing, reducer and phases, controller, SSE framing (split UTF-8, CRLF, comments, multiline, bounds, order, early EOF, stall, abort), validation, link policy, contract pin, boundaries |
| `npm run build && npm run check:assistant-disabled` | The publishable export has no assistant code |
| `npm run test:browser -- --project=chromium-1440` (`assistant-disabled.spec.ts`) | Real disabled export: no launcher, no assistant script, no request outside the known hosts |
| `ASSISTANT_API_DIR=<api checkout at tests/assistant/api-revision> npm run test:browser:assistant` | Enabled build + real fixture API, both over **HTTPS loopback** (throwaway self-signed certificate made with the system `openssl`, a test prerequisite, accepted only by the test servers and Playwright), in Chromium desktop/phone/reduced-motion, Firefox and WebKit desktop/phone: Secure HttpOnly `__Host-` session cookie with credentialed CORS and CSRF, ask, SSE stream, stop, minimize while streaming, keyboard and Escape, region vs modal semantics with inert background and contained Tab, motion hold, phone geometry, client navigation and reload history, English input with Spanish output and preserved historical answer languages, delete with confirmation, 200 % text and long text, API outage, axe |

Measured results, bundle impact and screenshots: `docs/verification/assistant.md`.

Not verified here: the real model's answers, production TLS/DNS/proxy/CORS between two different
hosts (on loopback both origins share the host `127.0.0.1`, so the cookie jar is shared across ports),
physical phones and keyboards, screen readers beyond axe and keyboard checks, and field Core Web
Vitals.

The original phone reflow issue at 200 % text was corrected in the separate storefront reflow
change. The enabled assistant has its own checks at 320 and 390 CSS pixels; those checks do not
replace the disabled storefront route matrix or testing physical on-screen keyboards.


### Official informational source verification

`tests/assistant/official-sources.spec.ts` exercises the real fixture session, CSRF and HTTP/SSE
flow, then enriches the response with synthetic article citations. It checks exactly three allowed
links; a separate envelope of at most three malicious citations rejects path/query/fragment variants, retains the answer and draft after minimizing, makes
one generation/session request, and makes no request to Hotmart. This is a consumer rendering and
continuity test; it does not prove web retrieval, article freshness, or backend persistence of the
synthetically enriched fields. Unit tests also cover canonicalization, ports, controls, credentials,
lookalike hosts, unknown redirect paths, and unchanged legacy policies. Provider web access remains
backend-owned and disabled by default; no new public contract field or browser web tool is added.
