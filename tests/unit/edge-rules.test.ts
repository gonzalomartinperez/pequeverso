import assert from "node:assert/strict";
import { test } from "node:test";
import {
  isAffiliateUrl,
  loadEdgeRules,
  toNextHeaders,
  toNextRedirects,
} from "../../tools/lib/edge-rules.ts";

// Golden and assertions use no environment values (affiliate links are build-time variables).
const rules = loadEdgeRules(undefined, {});

test("headers and redirects render from the rules", () => {
  const headers = toNextHeaders(rules);
  assert.ok(headers.some((h) => h.headers.some((x) => x.key === "Strict-Transport-Security")));
  assert.ok(headers.some((h) => h.source === "/build-info.json"));
  const flat = JSON.stringify(headers);
  assert.match(flat, /"no-store"/);
  assert.match(flat, /max-age=31536000, immutable/);
  assert.match(flat, /max-age=604800/);
  assert.deepEqual(
    toNextRedirects(rules).filter((r) => r.source.startsWith("/shop-2")),
    [],
  );
});

const HOTLINK = "https://go.hotmart.com/A00000000B";

test("affiliate redirects resolve from the build environment, never from the repository", () => {
  assert.ok(
    !rules.redirects.some((r) => r.id === "affiliate-alimentacion-bebe"),
    "skipped without variable",
  );
  assert.doesNotMatch(JSON.stringify(toNextRedirects(rules)), /hotmart\.com\/[A-Z0-9]/);

  const withLink = loadEdgeRules(undefined, {
    NEXT_PUBLIC_CHECKOUT_URL_ALIMENTACION_BEBE: HOTLINK,
  });
  const rule = withLink.redirects.find((r) => r.id === "affiliate-alimentacion-bebe");
  assert.equal(rule?.destination, HOTLINK);
  assert.deepEqual(
    toNextRedirects(withLink).find((r) => r.source === "/alimentacion-bebe/"),
    { source: "/alimentacion-bebe/", destination: HOTLINK, permanent: false },
  );
});

test("affiliate destinations must be plain https links (Hotmart or the producer's page)", () => {
  assert.ok(isAffiliateUrl(HOTLINK));
  assert.ok(isAffiliateUrl("https://pay.hotmart.com/X1?off=abc&checkoutMode=10"));
  assert.ok(isAffiliateUrl("https://curso.example.com/oferta?ref=A1%2FB&sck=x"));
  assert.ok(!isAffiliateUrl("http://go.hotmart.com/A1"));
  assert.ok(!isAffiliateUrl("https://go.hotmart.com/A1$1"));
  assert.ok(!isAffiliateUrl("https://go.hotmart.com/a b"));
  assert.throws(
    () =>
      loadEdgeRules(undefined, {
        NEXT_PUBLIC_CHECKOUT_URL_ALIMENTACION_BEBE: "javascript:alert(1)",
      }),
    /must be a plain https:\/\/ affiliate link/,
  );
});
