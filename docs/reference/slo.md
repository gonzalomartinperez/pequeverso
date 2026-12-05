# Health contract and service objectives

Facts about what the site exposes for monitoring and what is measured today. The site is a
statically prerendered Node standalone server (ADR-0010) with one server endpoint, the Meta
Conversions API relay, and one probe endpoint, health.

## Health endpoint

`GET /api/health/` (route handler `src/app/api/health/route.ts`, trailing slash canonical,
`Cache-Control: no-store` through the route and the `api-no-store` edge rule).

| Field | Meaning |
|---|---|
| `status` | `"ok"` when ready, else `"unavailable"` |
| `ready` | `true` once `public/build-info.json` beside the running server is readable and carries a real commit |
| `revision` | the commit SHA recorded by `tools/build-info.ts`; `"unknown"` when not ready |
| `builtAt` | ISO build time from the same record; `"unknown"` when not ready |

`revision` comes from `tools/build-info.ts`, which uses `GITHUB_SHA`, then `git rev-parse HEAD`, and only then the literal `unknown`; a build with none of them (no git metadata) reports not ready (503) and `tools/check-live.ts` fails on it, which is the intended signal. Whether the Hostinger build always has git metadata is not verified here; `post-deploy-verify.yml` already compares the published SHA. A ready record is cached for 5 seconds, a missing one is re-read on every request.

Status `200` when ready, `503` when not. Other methods answer `405`. The body has no other
field: no environment value, no credential, no request data, no personal data. `revision` is
the same value `build-info.json` already publishes. The record is read per request from the
server's working directory (`tools/start.ts` runs the standalone server from the directory that
holds `public/`), so a process started without its build record reports not ready instead of
serving a stale or invented revision. Contract tests: `tests/unit/health.test.ts` (unit) and
`tests/browser/smoke.spec.ts` (assembled site).

Consumers: `tools/smoke.ts` (200, `ready`, and the expected SHA when one is given) and
`tools/check-live.ts` (daily production check; a 404 is a warning until the endpoint is in the
revision serving production).

## Request id and relay log

Every response of `POST /api/meta/events/` carries `X-Request-Id`, a server-generated random
UUID (an inbound id is ignored, so the value cannot carry user data). When an upstream call to
Meta fails, the single log line is `meta-capi: <failure> rid=<id>`, where `<failure>` is the
class of failure, the upstream status and Meta's numeric error code and trace id. The line
never contains an email, IP address, cookie value, `fbp`/`fbc`, user agent or the access token;
`tests/unit/meta-capi-relay.test.ts` asserts it with an upstream that echoes personal data.

## Objectives

Targets, not contracts. The site is static content behind Hostinger and Cloudflare, with no
paging or on-call rota; the owner is the only responder.

| Objective | Target | Measured by |
|---|---|---|
| Availability of `/` and the product pages | at least 99.5 % per calendar month | the daily production check (one sample per day, so it detects outages longer than a day, not short ones) |
| Revision parity after a release | the deployed SHA equals the merged SHA | `post-deploy-verify.yml`, `tools/wait-for-revision.ts`, `build-info.json` |
| Health | `GET /api/health/` is `200` and `ready` | `tools/check-live.ts` |
| Relay does not block navigation | `202`/`204` answered before any upstream call | relay unit tests; upstream work runs in the background with a 3 s timeout and one retry |
| Core Web Vitals (lab) | LCP at most 2.5 s, CLS at most 0.1 | Lighthouse CI budgets (`lighthouserc.json`) |

No uptime history is recorded in the repository yet; the availability objective is verified
only by the daily check and by the production issue the workflow opens on failure
(`docs/reference/code-quality.md`).

## Build interplay

`/api/health/` reads `public/build-info.json` at request time, so `config/next.ts` excludes
`public/**` from that route's file trace (`outputFileTracingExcludes`); otherwise Next copies
`public/` into `.next/standalone` and `tools/ci/assemble-site.ts` rejects the unexpected entry.
The assembled site and `tools/start.ts` supply `public/` themselves.
