import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanEnv, runCli } from "./cli-process.ts";

const script = new URL("../../tools/check-env.ts", import.meta.url).pathname;
const cwd = new URL("../..", import.meta.url).pathname;

const valid = {
  NEXT_PUBLIC_SITE_URL: "https://example.test",
  NEXT_PUBLIC_CHECKOUT_URL_GRAFISMO_FONETICO: "https://pay.hotmart.com/X",
};

function check(overrides: Record<string, string>) {
  const env: Record<string, string | undefined> = { ...cleanEnv(), ...valid, ...overrides };
  for (const name of [
    "NEXT_PUBLIC_CHECKOUT_URL",
    "NEXT_PUBLIC_META_PIXEL_ID",
    "META_CAPI_ACCESS_TOKEN",
    "CSP_MODE",
  ])
    if (!(name in overrides)) env[name] = "";
  return runCli(script, [], cwd, env as NodeJS.ProcessEnv);
}

test("a minimal valid configuration passes", () => {
  const result = check({});
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /tracking: meta=off capi=off/);
});

test("each malformed variable is reported by name and fails the build", () => {
  const result = check({
    NEXT_PUBLIC_SITE_URL: "http://insecure.test",
    NEXT_PUBLIC_CHECKOUT_URL: "https://elsewhere.test/pay",
    NEXT_PUBLIC_META_PIXEL_ID: "123",
    META_CAPI_ACCESS_TOKEN: "short token",
    CSP_MODE: "block",
  });
  assert.equal(result.status, 1);
  for (const message of [
    "NEXT_PUBLIC_SITE_URL must be an https:// origin",
    "NEXT_PUBLIC_CHECKOUT_URL must start with https://pay.hotmart.com/",
    "NEXT_PUBLIC_META_PIXEL_ID must be 15-16 digits",
    "META_CAPI_ACCESS_TOKEN must be at least 32 characters without whitespace",
    'CSP_MODE must be empty, "enforce" or "report-only"',
  ])
    assert.ok(result.stderr.includes(`check-env: ${message}`), message);
});

test("a missing site URL and checkout are both required", () => {
  const result = check({
    NEXT_PUBLIC_SITE_URL: "",
    NEXT_PUBLIC_CHECKOUT_URL_GRAFISMO_FONETICO: "",
  });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /NEXT_PUBLIC_SITE_URL is required/);
  assert.match(result.stderr, /NEXT_PUBLIC_CHECKOUT_URL_GRAFISMO_FONETICO is required/);
});

test("an invalid product analytics flag is reported", () => {
  const result = check({ NEXT_PUBLIC_PRODUCT_ANALYTICS_ENABLED: "maybe" });
  assert.equal(result.status, 1);
  assert.ok(
    result.stderr.includes(
      "check-env: Product analytics requires a valid flag and bare API origin",
    ),
    result.stderr,
  );
});
