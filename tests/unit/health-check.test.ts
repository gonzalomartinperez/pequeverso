import assert from "node:assert/strict";
import { test } from "node:test";
import { judgeHealth, probeHealth } from "../../tools/lib/health-check.ts";

const sha = "0123456789abcdef0123456789abcdef01234567";
const good = {
  status: 200,
  cacheControl: "no-store",
  body: { status: "ok", ready: true, revision: sha },
};

test("a ready, uncached, real revision passes and names its short sha", () => {
  assert.deepEqual(judgeHealth(good), {
    status: "pass",
    detail: `ready, revision ${sha.slice(0, 12)}`,
  });
  assert.equal(judgeHealth(good, sha).status, "pass");
});

test("a different expected sha fails", () => {
  const verdict = judgeHealth(good, "f".repeat(40));
  assert.equal(verdict.status, "fail");
  assert.match(verdict.detail, /!= expected/);
});

for (const [name, probe, detail] of [
  [
    "not ready",
    { ...good, status: 503, body: { ready: false, revision: "unknown" } },
    /status 503.*ready=false.*no revision/,
  ],
  [
    "ready but unknown revision",
    { ...good, body: { ready: true, revision: "unknown" } },
    /no revision/,
  ],
  ["cacheable", { ...good, cacheControl: "max-age=60" }, /cache-control=max-age=60/],
  ["no cache header", { ...good, cacheControl: "" }, /cache-control=none/],
  ["not JSON", { ...good, body: null }, /ready=undefined/],
  ["a non-object body", { ...good, body: "ok" }, /ready=undefined/],
] as const) {
  test(`health fails when the response is ${name}`, () => {
    const verdict = judgeHealth(probe);
    assert.equal(verdict.status, "fail");
    assert.match(verdict.detail, detail);
  });
}

test("a 404 is only a warning (production predates the endpoint)", () => {
  const verdict = judgeHealth({ status: 404, cacheControl: "", body: null });
  assert.equal(verdict.status, "warn");
});

test("probeHealth requests the canonical path without following redirects and judges the answer", async () => {
  const calls: Array<[string, RequestInit | undefined]> = [];
  const answer =
    (init: ResponseInit, body: string) =>
    async (url: string | URL | Request, options?: RequestInit) => {
      calls.push([String(url), options]);
      return new Response(body, init);
    };
  const ok = await probeHealth(
    "https://example.invalid",
    answer(
      { headers: { "cache-control": "no-store" } },
      JSON.stringify({ ready: true, revision: sha }),
    ),
    sha,
  );
  assert.equal(ok.status, "pass");
  assert.equal(calls[0]?.[0], "https://example.invalid/api/health/");
  assert.equal(calls[0]?.[1]?.redirect, "manual");
  const html = await probeHealth(
    "https://example.invalid",
    answer({ status: 308, headers: { location: "/api/health/" } }, "<html>"),
  );
  assert.equal(html.status, "fail");
});
