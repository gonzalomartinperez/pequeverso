import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import * as route from "../../src/app/api/health/route.ts";

// The route reads `public/build-info.json` relative to the server's working directory, exactly
// as the standalone server does (tools/start.ts chdirs into it).
const originalCwd = process.cwd();
const dirs: string[] = [];
after(() => {
  process.chdir(originalCwd);
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function serverDir(buildInfo: string | null): void {
  const dir = mkdtempSync(join(tmpdir(), "pv-health-"));
  dirs.push(dir);
  mkdirSync(join(dir, "public"));
  if (buildInfo !== null) writeFileSync(join(dir, "public", "build-info.json"), buildInfo);
  process.chdir(dir);
}

const sha = "0123456789abcdef0123456789abcdef01234567";

test("health reports the built revision with a ready flag and nothing else", async () => {
  serverDir(
    JSON.stringify({
      sha,
      ref: "main",
      builtAt: "2026-12-05T10:00:00.000Z",
      output: "standalone",
      assistant: "disabled",
    }),
  );
  const response = route.GET();
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.match(response.headers.get("content-type") ?? "", /^application\/json/);
  assert.deepEqual(await response.json(), {
    status: "ok",
    ready: true,
    revision: sha,
    builtAt: "2026-12-05T10:00:00.000Z",
  });
});

for (const [name, content] of [
  ["missing", null],
  ["malformed", "{not json"],
  ["not an object", "null"],
  ["without a commit", JSON.stringify({ builtAt: "2026-12-05T10:00:00.000Z" })],
  ["with an unknown commit", JSON.stringify({ sha: "unknown" })],
] as const) {
  test(`health is unavailable (503, not ready) when the build record is ${name}`, async () => {
    serverDir(content);
    const response = route.GET();
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), {
      status: "unavailable",
      ready: false,
      revision: "unknown",
      builtAt: "unknown",
    });
  });
}

test("health never echoes secrets from the environment or extra build-info fields", async () => {
  process.env.META_CAPI_ACCESS_TOKEN = "synthetic-secret-token";
  serverDir(JSON.stringify({ sha, secret: "synthetic-extra-field" }));
  const text = JSON.stringify(await route.GET().json());
  assert.equal(text.includes("synthetic-secret-token"), false);
  assert.equal(text.includes("synthetic-extra-field"), false);
  delete process.env.META_CAPI_ACCESS_TOKEN;
});

test("health accepts GET only", () => {
  for (const handler of [route.POST, route.PUT, route.PATCH, route.DELETE, route.OPTIONS]) {
    const response = handler();
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("allow"), "GET, HEAD");
  }
});
