// Read-only daily checks against a live origin that smoke.ts does not cover: TLS expiry, header
// matrix, sitemap/robots, Hotmart checkout link on the landing, Meta CAPI relay probe and a crawl of
// every internal href/src on the sitemap pages. Never sends real events.
// Usage: node tools/check-live.ts https://pequeverso.com
// Prints one line per check, appends a table to $GITHUB_STEP_SUMMARY, writes the failed check names
// to $GITHUB_OUTPUT (`failed=`), exits 1 on any failure. Warnings never fail the run.
import { appendFileSync } from "node:fs";
import { connect } from "node:tls";
import { affiliateSources } from "./lib/edge-rules.ts";
import { checkInternalLink } from "./lib/live-links.ts";

const base = (process.argv[2] || "https://pequeverso.com").replace(/\/$/, "");
const MIN_TLS_DAYS = 14;
type Status = "pass" | "fail" | "warn";
const results: { name: string; status: Status; detail: string }[] = [];
const record = (name: string, status: Status, detail: string): void => {
  results.push({ name, status, detail });
  console.log(`${status === "pass" ? "✔" : status === "warn" ? "⚠" : "✖"} ${name}: ${detail}`);
};

const get = (path: string, init?: RequestInit): Promise<Response> =>
  fetch(new URL(path, `${base}/`), { redirect: "manual", ...init });

async function tlsDays(): Promise<void> {
  const { hostname } = new URL(base);
  const validTo = await new Promise<string>((resolve, reject) => {
    const socket = connect(
      { host: hostname, port: 443, servername: hostname, timeout: 10_000 },
      () => {
        resolve(socket.getPeerCertificate().valid_to);
        socket.end();
      },
    );
    socket.on("error", reject);
    socket.on("timeout", () => socket.destroy(new Error("TLS timeout")));
  });
  const days = Math.floor((Date.parse(String(validTo)) - Date.now()) / 86_400_000);
  record(
    "TLS certificate",
    days >= MIN_TLS_DAYS ? "pass" : "fail",
    `${days} days left (${validTo})`,
  );
}

/** Last day production may still serve the report-only CSP (ADR-0014); bump only with the M7 date. */
const CSP_ENFORCED_FROM = "2026-11-28";

async function headers(): Promise<void> {
  const html = await get("/");
  const h = html.headers;
  const missing: Array<[string, RegExp]> = (
    [
      ["strict-transport-security", /max-age=\d+/],
      ["x-content-type-options", /^nosniff$/],
      ["referrer-policy", /./],
      ["x-frame-options", /./],
      ["cache-control", /no-cache/],
    ] satisfies Array<[string, RegExp]>
  ).filter(([name, re]) => !re.test(h.get(name) || ""));
  // Hostinger adds its own `content-security-policy: upgrade-insecure-requests`, so any CSP header
  // is not proof: the site policy must carry `default-src 'self'`. Production still serves the old
  // report-only policy until M7 (ADR-0014), so until CSP_ENFORCED_FROM the report-only form is a
  // warning (production-daily stays green); from that date only the enforced header passes.
  const sitePolicy = /default-src 'self'/;
  const enforced = sitePolicy.test(h.get("content-security-policy") || "");
  const reportOnly = sitePolicy.test(h.get("content-security-policy-report-only") || "");
  const reportOnlyAllowed = new Date() < new Date(CSP_ENFORCED_FROM);
  record(
    "Content-Security-Policy on / (enforced, default-src 'self')",
    enforced ? "pass" : reportOnly && reportOnlyAllowed ? "warn" : "fail",
    enforced
      ? "enforced"
      : reportOnly
        ? `report-only only (accepted until ${CSP_ENFORCED_FROM}, the M7 deploy)`
        : "no site policy with default-src 'self'",
  );
  record(
    "Headers on /",
    missing.length ? "fail" : "pass",
    missing.length
      ? `missing ${missing.map(([n]) => n).join(", ")}`
      : "HSTS, nosniff, referrer, frame, no-cache",
  );

  const asset = (await html.text()).match(/\/_next\/static\/[^"']+\.js/)?.[0];
  const assetCache = asset
    ? (await get(asset, { method: "HEAD" })).headers.get("cache-control") || ""
    : "";
  record(
    "Headers on /_next/static",
    /immutable/.test(assetCache) ? "pass" : "fail",
    assetCache || "no asset found",
  );

  const infoCache = (await get("/build-info.json")).headers.get("cache-control") || "";
  record(
    "Headers on /build-info.json",
    /no-store/.test(infoCache) ? "pass" : "warn",
    infoCache || "no Cache-Control (edge rule expects no-store)",
  );
}

async function sitemapAndRobots(): Promise<string[]> {
  const robots = await get("/robots.txt");
  const robotsText = robots.ok ? await robots.text() : "";
  record(
    "robots.txt",
    robots.ok && /Sitemap:\s*https?:\/\//i.test(robotsText) ? "pass" : "fail",
    `${robots.status}`,
  );
  const sitemap = await get("/sitemap.xml");
  const locs = sitemap.ok
    ? [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1] ?? "")
    : [];
  record("sitemap.xml", locs.length ? "pass" : "fail", `${sitemap.status}, ${locs.length} URLs`);
  return locs;
}

async function checkoutLink(): Promise<void> {
  const res = await get("/grafismo-fonetico/");
  const hrefs = [
    ...(await res.text()).matchAll(/href="(https:\/\/pay\.hotmart\.com\/[^"]+)"/g),
  ].map((m) => m[1]);
  record(
    "Hotmart checkout link",
    hrefs.length ? "pass" : "fail",
    hrefs.length
      ? `${hrefs.length} link(s) to pay.hotmart.com`
      : "no href to https://pay.hotmart.com/ on /grafismo-fonetico/",
  );
}

async function relayProbe(): Promise<void> {
  const res = await get("/api/meta/events/", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ events: [] }),
  });
  const states: Record<number, string> = {
    400: "enabled (empty batch rejected)",
    204: "disabled (no token)",
  };
  const state = states[res.status];
  const detail =
    state ??
    (res.status === 308 || res.status === 404
      ? `${res.status}: relay not deployed`
      : `unexpected ${res.status}`);
  record("Conversions API relay", state ? "pass" : "fail", detail);
}

async function health(): Promise<void> {
  const res = await get("/api/health/");
  let body: { ready?: unknown; revision?: unknown } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    // Reported below as a failure: a health endpoint must answer JSON.
  }
  const cache = res.headers.get("cache-control") || "";
  const ok =
    res.status === 200 &&
    body.ready === true &&
    typeof body.revision === "string" &&
    body.revision !== "unknown" &&
    /no-store/.test(cache);
  // 404 means the revision serving production predates the endpoint (it ships with the next
  // release to main): a warning, so production-daily stays green until then.
  record(
    "Health /api/health/",
    ok ? "pass" : res.status === 404 ? "warn" : "fail",
    ok
      ? `ready, revision ${String(body.revision).slice(0, 12)}`
      : `${res.status}, ready=${String(body.ready)}, cache-control=${cache || "none"}`,
  );
}

async function crawl(pages: string[]): Promise<void> {
  const targets = new Set<string>();
  for (const page of pages) {
    const html = await (await fetch(page)).text();
    // /cdn-cgi/ is injected by Cloudflare (email obfuscation) and is not part of the site.
    for (const m of html.matchAll(/(?:href|src)="(\/[^"/][^"]*|\/)"/g))
      if (!m[1]?.startsWith("/cdn-cgi/")) targets.add((m[1] ?? "/").split("#")[0] ?? "/");
  }
  const broken: string[] = [];
  const affiliatePaths = new Set(affiliateSources());
  let affiliateRedirects = 0;
  const queue = [...targets];
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let t = queue.shift(); t !== undefined; t = queue.shift()) {
        const result = await checkInternalLink(base, t, affiliatePaths);
        if (!result.ok) broken.push(`${t} → ${result.detail}`);
        if (result.affiliateRedirect) affiliateRedirects++;
      }
    }),
  );
  record(
    "Internal links",
    broken.length ? "fail" : "pass",
    broken.length
      ? broken.slice(0, 10).join("; ")
      : `${targets.size} URLs from ${pages.length} pages resolve; ${affiliateRedirects} approved affiliate redirect(s), external merchant responses not probed`,
  );
}

for (const check of [tlsDays, headers, checkoutLink, relayProbe, health]) {
  await check().catch((error: unknown) =>
    record(check.name, "fail", error instanceof Error ? error.message : String(error)),
  );
}
const pages: string[] = await sitemapAndRobots().catch((error: unknown) => {
  record("sitemap/robots", "fail", String(error));
  return [];
});
if (pages.length)
  await crawl(pages).catch((error) => record("Internal links", "fail", String(error)));

const failed = results.filter((r) => r.status === "fail").map((r) => r.name);
const icon: Record<Status, string> = { pass: "✅", warn: "⚠️", fail: "❌" };
const stepSummary = process.env.GITHUB_STEP_SUMMARY;
if (stepSummary) {
  const rows = results.map(
    (r) => `| ${r.name} | ${icon[r.status]} | ${r.detail.replace(/[\\|]/g, "\\$&")} |`,
  );
  appendFileSync(
    stepSummary,
    `${["## Live checks", "", "| Check | | Detail |", "|---|---|---|", ...rows, ""].join("\n")}\n`,
  );
}
const stepOutput = process.env.GITHUB_OUTPUT;
if (stepOutput) appendFileSync(stepOutput, `failed=${failed.join(", ")}\n`);
for (const r of results.filter((x) => x.status === "warn"))
  console.log(`::warning title=${r.name}::${r.detail}`);
if (failed.length) process.exit(1);
