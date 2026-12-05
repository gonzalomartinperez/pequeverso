import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createMetaCapiRelay,
  MAX_BODY_BYTES,
  readBodyCapped,
  type UpstreamResult,
} from "../../src/features/tracking/adapters/server/meta-capi.ts";

const now = 1_800_000_000_000;
const bodyText = JSON.stringify({
  events: [
    {
      name: "PageView",
      eventId: "3f1c2a9e-5b7d-4c8e-9a1b-2c3d4e5f6a7b",
      time: now,
      sourceUrl: "https://example.invalid/",
    },
  ],
});

for (const { name, responses, expected, message } of [
  {
    name: "server error followed by success",
    responses: [500, 200],
    expected: { status: 200, ok: true, attempts: 2 },
    message: "",
  },
  {
    name: "repeated throttling",
    responses: [429, 429],
    expected: { status: 429, ok: false, attempts: 2 },
    message: "upstream 4xx 429",
  },
  {
    name: "network failures",
    responses: [new TypeError("synthetic failure"), new TypeError("synthetic failure")],
    expected: { status: 0, ok: false, attempts: 2 },
    message: "upstream error TypeError",
  },
  {
    name: "permanent client error",
    responses: [400],
    expected: { status: 400, ok: false, attempts: 1 },
    message: "upstream 4xx 400",
  },
]) {
  test(`relay handles ${name} without a listening server or real network`, async () => {
    const calls: RequestInit[] = [];
    const logs: string[] = [];
    const results: UpstreamResult[] = [];
    const token = "synthetic-unit-test-token";
    const relay = createMetaCapiRelay({
      pixelId: "1234567890123456",
      accessToken: token,
      siteUrl: "https://example.invalid/",
      now: () => now,
      fetchImpl: async (_url, init) => {
        assert.ok(init);
        calls.push(init);
        const response = responses[calls.length - 1];
        assert.ok(response !== undefined, "the relay must not exceed its retry budget");
        if (response instanceof Error) throw response;
        return new Response(response === 400 ? "not JSON" : "null", { status: response });
      },
      log: (line) => logs.push(line),
      onResult: (result) => results.push(result),
    });
    assert.equal(
      relay.process({
        method: "POST",
        bodyText,
        contentType: "application/json",
        cookie: "pv_consent=a1m1.v3",
      }).status,
      202,
    );
    await Promise.all(relay.pending);
    assert.deepEqual(results, [expected]);
    assert.equal(calls.length, expected.attempts);
    assert.equal(relay.pending.size, 0);
    assert.deepEqual(logs, message ? [`meta-capi: ${message}`] : []);
    for (const call of calls) {
      assert.deepEqual(JSON.parse(String(call.body)).data[0].user_data, {});
      assert.equal(Object.hasOwn(JSON.parse(String(call.body)).data[0], "custom_data"), false);
    }
    assert.equal(
      logs.some((line) => line.includes(token)),
      false,
    );
  });
}

test("the failure log carries the opaque request id and no personal data or credential", async () => {
  const logs: string[] = [];
  const token = "synthetic-unit-test-token";
  const email = "parent@example.invalid";
  const ip = "203.0.113.77";
  const fbp = "fb.1.1800000000000.1234567890";
  const fbc = "fb.1.1800000000000.AbCdEfGhIjKl";
  const requestId = "7d444840-9dc0-4f7b-9d6a-1a2b3c4d5e6f";
  const relay = createMetaCapiRelay({
    pixelId: "1234567890123456",
    accessToken: token,
    siteUrl: "https://example.invalid/",
    now: () => now,
    // The upstream echoes personal data in its error body: it must not reach the log.
    fetchImpl: async () =>
      new Response(JSON.stringify({ error: { code: 190, message: `${email} ${ip}` } }), {
        status: 400,
      }),
    log: (line) => logs.push(line),
  });
  const body = JSON.stringify({
    events: [
      {
        name: "PageView",
        eventId: "3f1c2a9e-5b7d-4c8e-9a1b-2c3d4e5f6a7b",
        time: now,
        sourceUrl: "https://example.invalid/?email=parent%40example.invalid",
        fbp,
        fbc,
      },
    ],
  });
  const cookie = `pv_consent=a1m1.v3; fbp=${fbp}; session=cookie-value-secret`;
  assert.equal(
    relay.process({
      method: "POST",
      bodyText: body,
      contentType: "application/json",
      cookie,
      ip,
      userAgent: "Mozilla/5.0 synthetic",
      requestId,
    }).status,
    202,
  );
  await Promise.all(relay.pending);
  assert.deepEqual(logs, [`meta-capi: upstream 4xx 400 code=190 rid=${requestId}`]);
  for (const forbidden of [
    token,
    email,
    ip,
    fbp,
    fbc,
    "cookie-value-secret",
    "Mozilla",
    "pv_consent",
  ]) {
    assert.equal(
      logs.some((line) => line.includes(forbidden)),
      false,
      `log leaked ${forbidden}`,
    );
  }
});

/** A chunked body: a stream of `chunks` with no declared length, recording pulls and cancellation. */
function chunkedBody(chunks: Uint8Array[]) {
  const state = { pulled: 0, cancelled: false };
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[state.pulled];
      state.pulled += 1;
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
    cancel() {
      state.cancelled = true;
    },
  });
  return { stream, state };
}

test("a chunked body over the cap is refused while reading and the stream is cancelled", async () => {
  const chunk = new Uint8Array(4 * 1024).fill(97);
  // Unbounded source: 100 chunks of 4 KiB with no Content-Length anywhere.
  const { stream, state } = chunkedBody(Array.from({ length: 100 }, () => chunk));
  const outcome = await readBodyCapped(stream, MAX_BODY_BYTES);
  assert.deepEqual(outcome, { ok: false, reason: "size" });
  assert.equal(state.cancelled, true);
  assert.ok(state.pulled <= 6, `read ${state.pulled} chunks past a 16 KiB cap`);
});

test("a chunked body at exactly the cap is accepted and one byte more is not", async () => {
  const at = chunkedBody([new Uint8Array(MAX_BODY_BYTES - 1).fill(97), new Uint8Array(1).fill(98)]);
  const accepted = await readBodyCapped(at.stream, MAX_BODY_BYTES);
  assert.equal(accepted.ok && accepted.text.length, MAX_BODY_BYTES);
  const over = chunkedBody([new Uint8Array(MAX_BODY_BYTES).fill(97), new Uint8Array(1).fill(98)]);
  assert.deepEqual(await readBodyCapped(over.stream, MAX_BODY_BYTES), {
    ok: false,
    reason: "size",
  });
});

test("the cap counts bytes, not characters, and multi-byte text split across chunks decodes", async () => {
  const bytes = new TextEncoder().encode(JSON.stringify({ n: "ñandú" }));
  const split = chunkedBody([bytes.slice(0, 9), bytes.slice(9)]);
  const outcome = await readBodyCapped(split.stream, MAX_BODY_BYTES);
  assert.deepEqual(outcome, { ok: true, text: '{"n":"ñandú"}' });
  const wide = chunkedBody([new TextEncoder().encode("ñ".repeat(MAX_BODY_BYTES / 2 + 1))]);
  assert.deepEqual(await readBodyCapped(wide.stream, MAX_BODY_BYTES), {
    ok: false,
    reason: "size",
  });
});

test("a missing body is empty and a failing stream is a body error", async () => {
  assert.deepEqual(await readBodyCapped(null, MAX_BODY_BYTES), { ok: true, text: "" });
  const broken = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.error(new Error("boom"));
    },
  });
  assert.deepEqual(await readBodyCapped(broken, MAX_BODY_BYTES), { ok: false, reason: "body" });
});

test("a Request without Content-Length is bounded through the same reader", async () => {
  const request = new Request("https://example.invalid/api/meta/events/", {
    method: "POST",
    body: new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.enqueue(new Uint8Array(8 * 1024).fill(97));
      },
    }),
    duplex: "half",
  } as RequestInit);
  assert.equal(request.headers.get("content-length"), null);
  assert.deepEqual(await readBodyCapped(request.body, MAX_BODY_BYTES), {
    ok: false,
    reason: "size",
  });
});

test("free-form upstream error fields never reach the log", async () => {
  const logs: string[] = [];
  const relay = createMetaCapiRelay({
    pixelId: "1234567890123456",
    accessToken: "synthetic-unit-test-token",
    siteUrl: "https://example.invalid/",
    now: () => now,
    fetchImpl: async () =>
      new Response(
        JSON.stringify({ error: { code: "parent@example.invalid", fbtrace_id: "a b\nc@d" } }),
        { status: 400 },
      ),
    log: (line) => logs.push(line),
  });
  relay.process({
    method: "POST",
    bodyText,
    contentType: "application/json",
    cookie: "pv_consent=a1m1.v3",
  });
  await Promise.all(relay.pending);
  assert.deepEqual(logs, ["meta-capi: upstream 4xx 400"]);
});
