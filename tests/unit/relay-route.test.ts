import assert from "node:assert/strict";
import { after, test } from "node:test";
import * as route from "../../src/app/api/meta/events/route.ts";

// The route handler itself, with the relay enabled by synthetic credentials. No test below reaches
// the upstream call: every request is refused or dropped before a batch is forwarded.
const saved = { ...process.env };
process.env.NEXT_PUBLIC_META_PIXEL_ID = "1234567890123456";
process.env.META_CAPI_ACCESS_TOKEN = "synthetic-route-test-token";
process.env.NEXT_PUBLIC_SITE_URL = "https://example.invalid";
after(() => {
  process.env = saved;
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function post(body: BodyInit | ReadableStream<Uint8Array>): Request {
  return new Request("https://example.invalid/api/meta/events/", {
    method: "POST",
    headers: { "content-type": "application/json", cookie: "pv_consent=a1m1.v3" },
    body,
    duplex: "half",
  } as RequestInit);
}

test("an oversize chunked body without Content-Length gets 413, no-store and a request id", async () => {
  let pulls = 0;
  const request = post(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        controller.enqueue(new Uint8Array(4 * 1024).fill(97));
      },
    }),
  );
  assert.equal(request.headers.get("content-length"), null);
  const response = await route.POST(request);
  assert.equal(response.status, 413);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("x-request-id") ?? "", UUID);
  assert.deepEqual(await response.json(), { error: "size" });
  assert.ok(pulls < 20, `kept reading after the cap (${pulls} pulls)`);
});

test("a declared oversize length is refused before reading", async () => {
  const request = new Request("https://example.invalid/api/meta/events/", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "20000" },
    body: "{}",
  });
  const response = await route.POST(request);
  assert.equal(response.status, 413);
  assert.match(response.headers.get("x-request-id") ?? "", UUID);
});

test("a small body passes the cap and meets the normal validation (400 for an empty batch)", async () => {
  const response = await route.POST(post(JSON.stringify({ events: [] })));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "events" });
  assert.match(response.headers.get("x-request-id") ?? "", UUID);
});

test("each request gets its own request id and an inbound one is ignored", async () => {
  const ids = new Set<string>();
  for (let i = 0; i < 3; i += 1) {
    const request = post(JSON.stringify({ events: [] }));
    request.headers.set("x-request-id", "attacker-controlled");
    const response = await route.POST(request);
    ids.add(response.headers.get("x-request-id") ?? "");
  }
  assert.equal(ids.size, 3);
  assert.equal(ids.has("attacker-controlled"), false);
});

test("a BOM-prefixed body is read as request.text() would", async () => {
  const body = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('{"events":[]}')]);
  const response = await route.POST(post(body));
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "events" });
});

test("non-POST methods are 405 with Allow", () => {
  assert.equal(route.GET().status, 405);
  assert.equal(route.GET().headers.get("allow"), "POST");
});
