# Threat model: Conversions API relay and consent gate

STRIDE-lite, facts only. Scope: the same-origin relay `POST /api/meta/events/` (route handler
`src/app/api/meta/events/route.ts`, core `src/features/tracking/adapters/server/meta-capi.ts`)
and the consent gate that guards it (`src/features/consent/domain/policy.ts`, ADR-0011, ADR-0016,
ADR-0005). Out of scope: Hotmart (owns payment, delivery and refunds), the Hostinger and
Cloudflare platforms, and the disabled assistant. Each row names the control and the test or file
that holds it; "residual" is what the controls do not remove.

## Assets and boundaries

| Asset | Where it lives |
|---|---|
| `META_CAPI_ACCESS_TOKEN` | server environment only; sent to Graph API as a `Authorization: Bearer` header; never in a build, URL, body, log or response |
| Visitor events (name, event id, page URL, allowlisted params, `fbp`, `fbc`) | browser, then relay memory (request handling, then the background upstream call and its one retry, which run after the `202`), then Graph API; nothing is stored |
| Client IP and user agent | request headers; forwarded to Graph API only for a granted batch; never logged |
| Consent choice | cookie `pv_consent` (`a<0|1>m<0|1>.v<version>`, `SameSite=Lax; Secure`, 180 days) and local storage |

Boundaries: browser to relay (untrusted input), relay to `graph.facebook.com` (outbound, token),
the edge (Cloudflare, Hostinger) in front of the relay (supplies `cf-connecting-ip` and
`x-forwarded-for`).

## Relay

| Threat | Control | Residual |
|---|---|---|
| Spoofing: a non-browser client posts events | `Origin`, when present, must be the site or the request host (`403`); consent cookie required; strict allowlist; UUID v4 event ids; `sourceUrl` must be on the site origin | there is no authentication: a script can omit `Origin` and forge the cookie, so it can submit allowlisted events for itself, within the rate limit |
| Spoofing: forged forwarding headers choose the rate-limit key | `cf-connecting-ip` first, then the first valid `x-forwarded-for` entry; only plain IPv4/IPv6 values count; the route does not read the socket address, so a request with neither header shares one `unknown` rate-limit bucket | behind a proxy that does not overwrite `x-forwarded-for` a client can pick its own key |
| Tampering: crafted payload reaches Graph API | validation rejects unknown event names, `InitiateCheckout`/`Purchase`/`PlaceAnOrder`/`begin_checkout`, unknown params, non-finite numbers, strings over 200 chars, malformed `fbp`/`fbc`; at most 10 events; `event_time` clamped to the last 10 minutes; input never echoed (`400 { "error": "<field>" }`) | none known beyond the allowlisted fields |
| Repudiation: no trail of what was relayed | each response carries a server-generated `X-Request-Id`; a failed upstream call logs one line with that id, the failure class, upstream status, Meta error code and trace id | accepted: payloads are deliberately not logged, so a single event cannot be reconstructed |
| Information disclosure: token or personal data leaks | token only in the bearer header; failure log asserted free of email, IP, `fbp`/`fbc`, cookie values, user agent and token (`tests/unit/meta-capi-relay.test.ts`); `GET /api/health/` returns a revision only; responses are `Cache-Control: no-store` | Meta receives IP, user agent, `fbp` and `fbc` for granted batches by design (ADR-0005); the site collects no other personal data |
| Denial of service (the body is read, bounded to 16 KiB, before the consent, content-type and rate-limit checks run): large or many requests | body over 16 KiB gets `413` (declared `Content-Length`, and the bytes actually read: a chunked body is counted while streaming and the reader is cancelled at the cap; closing the connection is left to the Node server); token bucket of 60 events per minute per client IP; upstream call runs after the `202`, with a 3 s timeout and one retry; limiter map pruned past 10,000 keys | the limiter is per process and in memory; distributed floods are the edge's concern |
| Elevation of privilege: relay used for more than events | no state change on the site; no credential or session; the route accepts `POST` only (`405` with `Allow: POST` otherwise) | none known |

## Consent

| Threat | Control | Residual |
|---|---|---|
| Events relayed without consent | default is no analytics and no marketing (ADR-0011); the relay drops a batch with `204` unless the `Cookie` header carries exactly one `pv_consent` cookie whose value grants marketing under the current version | none for honest browsers |
| Stale or ambiguous grant | version is compared as exact text (`v03` never grants); duplicate cookies never grant; bumping `CONSENT_VERSION` re-prompts everyone | none known |
| Withdrawal not honoured | the banner withdraws the pixel and the relay buffer; without a stored grant the adapter drops the buffer and expires the grant cookie | events already sent to Meta are not recalled |
| Forged consent cookie | the cookie is not signed: the server cannot tell a real choice from a forged one | a visitor can only grant marketing for their own requests; accepted |
| Third parties before consent | `third_party_requests_before_consent == 0` on public routes, asserted in `tests/browser/tracking.spec.ts` (Hotmart is the only allowed exception, ADR-0011) | see ADR-0011 |
