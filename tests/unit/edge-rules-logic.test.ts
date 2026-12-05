import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import {
  affiliateEnvNames,
  affiliateSources,
  applyCspMode,
  CHECKOUT_ENV_PATTERN,
  type EdgeRules,
  hstsValue,
  isAffiliateUrl,
  loadEdgeRules,
  resolveEdgeRules,
  toNextHeaders,
  toNextRedirects,
  validateEdgeRules,
} from "../../tools/lib/edge-rules.ts";

function at<T>(list: readonly T[], index: number): T {
  const value = list[index];
  assert.ok(value !== undefined, `no entry at ${index}`);
  return value;
}

const LINK = "https://go.example.com/A1";
const CSP = "default-src 'self'; connect-src 'self'; img-src 'self'";

function base(): EdgeRules {
  return {
    canonicalHost: "example.com",
    hsts: { enabled: true, maxAge: 300, includeSubDomains: false },
    redirects: [
      { id: "old", source: "/old/", destination: "/new/", permanent: true },
      { id: "temp", source: "/temp/", destination: "/t/", permanent: false },
      { id: "gone", source: "/gone/", gone: true },
      {
        id: "aff",
        source: "/aff/",
        destinationEnv: "NEXT_PUBLIC_CHECKOUT_URL_AFF",
        permanent: false,
      },
    ],
    headers: [
      { id: "all", source: "/:path*", headers: { "X-A": "1" } },
      {
        id: "csp",
        source: "/",
        productAnalyticsConnectOrigin: true,
        headers: {
          "Content-Security-Policy": CSP,
          "Content-Security-Policy-Report-Only": CSP,
        },
      },
    ],
  };
}

const invalid = (change: (rules: EdgeRules) => void, message: RegExp): void => {
  const rules = base();
  change(rules);
  assert.throws(() => validateEdgeRules(rules), message);
};

describe("isAffiliateUrl", () => {
  const ok = [
    LINK,
    "https://a.b/p?x=1&y=2#frag",
    "https://u@a.b/p",
    "https://a.b/~x+y,z!*-_%2F:@=",
  ];
  const bad = [
    "http://a.b/",
    "https://localhost/",
    "https://a.b/ x",
    'https://a.b/"x',
    "https://a.b/'x",
    "https://a.b/$x",
    "https://a.b/<x>",
    "https://a.b/{x}",
    "https://a.b/\\x",
    "https://a.b/;x",
    "not a url",
    "",
    "javascript:alert(1)",
    "ftp://a.b/",
  ];
  for (const value of ok) it(`accepts ${value}`, () => assert.equal(isAffiliateUrl(value), true));
  for (const value of bad)
    it(`rejects ${JSON.stringify(value)}`, () => assert.equal(isAffiliateUrl(value), false));
  it("checks the whole string, not a prefix or a suffix", () => {
    assert.equal(isAffiliateUrl("https://a.b/x\n$"), false);
    assert.equal(isAffiliateUrl("https://a.b/x\t"), false);
  });
});

describe("CHECKOUT_ENV_PATTERN", () => {
  for (const [value, ok] of [
    ["NEXT_PUBLIC_CHECKOUT_URL_A", true],
    ["NEXT_PUBLIC_CHECKOUT_URL_A_1", true],
    ["NEXT_PUBLIC_CHECKOUT_URL_", false],
    ["NEXT_PUBLIC_CHECKOUT_URL_a", false],
    ["XNEXT_PUBLIC_CHECKOUT_URL_A", false],
    ["NEXT_PUBLIC_CHECKOUT_URL_A-B", false],
    ["NEXT_PUBLIC_CHECKOUT_URL_A\n", false],
  ] as const)
    it(`${JSON.stringify(value)} -> ${ok}`, () =>
      assert.equal(CHECKOUT_ENV_PATTERN.test(value), ok));
});

describe("affiliate names and sources from a rules file", () => {
  it("lists only rules that declare destinationEnv, in file order", () => {
    const dir = mkdtempSync(join(tmpdir(), "edge-rules-"));
    try {
      const rules = base();
      rules.redirects.push({
        id: "aff2",
        source: "/aff2/",
        destinationEnv: "NEXT_PUBLIC_CHECKOUT_URL_TWO",
        permanent: false,
      });
      const path = join(dir, "rules.json");
      writeFileSync(path, JSON.stringify(rules));
      assert.deepEqual(affiliateEnvNames(path), [
        "NEXT_PUBLIC_CHECKOUT_URL_AFF",
        "NEXT_PUBLIC_CHECKOUT_URL_TWO",
      ]);
      assert.deepEqual(affiliateSources(path), ["/aff/", "/aff2/"]);
      assert.deepEqual(
        loadEdgeRules(path, {}).redirects.map((r) => r.id),
        ["old", "temp", "gone"],
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("validateEdgeRules", () => {
  it("accepts a coherent rule set", () => assert.doesNotThrow(() => validateEdgeRules(base())));

  it("rejects duplicate ids across redirects and headers, and empty ids", () => {
    invalid((r) => (at(r.headers, 0).id = "old"), /duplicate or missing id "old"/);
    invalid((r) => (at(r.redirects, 1).id = "old"), /duplicate or missing id "old"/);
    invalid((r) => (at(r.redirects, 0).id = ""), /duplicate or missing id ""/);
  });

  it("rejects sources that do not start with a slash", () => {
    invalid((r) => (at(r.redirects, 0).source = "old/"), /source must start with "\/" \(old\)/);
    invalid((r) => (at(r.headers, 0).source = "x"), /source must start with "\/" \(all\)/);
  });

  it("requires a destination or gone", () => {
    invalid(
      (r) => delete at(r.redirects, 0).destination,
      /redirect old needs a destination or gone:true/,
    );
    invalid((r) => (at(r.redirects, 0).destination = ""), /needs a destination or gone:true/);
  });

  it("detects a wildcard redirect that would loop, but not a plain prefix", () => {
    invalid((r) => {
      at(r.redirects, 0).source = "/old/*";
      at(r.redirects, 0).destination = "/old/*/new";
    }, /redirect old would loop/);
    assert.doesNotThrow(() => {
      const rules = base();
      at(rules.redirects, 0).source = "/old/*";
      at(rules.redirects, 0).destination = "/elsewhere/";
      validateEdgeRules(rules);
    });
    assert.doesNotThrow(() => {
      const rules = base();
      at(rules.redirects, 0).source = "/old";
      at(rules.redirects, 0).destination = "/old/new";
      validateEdgeRules(rules);
    });
  });

  it("constrains affiliate rules", () => {
    invalid((r) => (at(r.redirects, 3).destinationEnv = "OTHER"), /aff destinationEnv must match/);
    invalid((r) => (at(r.redirects, 3).destinationEnv = ""), /aff destinationEnv must match/);
    invalid(
      (r) => (at(r.redirects, 3).destination = LINK),
      /must be temporary and have no destination/,
    );
    invalid((r) => (at(r.redirects, 3).gone = true), /must be temporary and have no destination/);
    invalid((r) => (at(r.redirects, 3).permanent = true), /must be temporary/);
    invalid((r) => delete at(r.redirects, 3).permanent, /must be temporary/);
  });
});

describe("resolveEdgeRules", () => {
  it("keeps plain redirects untouched and fills the affiliate destination, trimmed", () => {
    const resolved = resolveEdgeRules(base(), {
      NEXT_PUBLIC_CHECKOUT_URL_AFF: `  ${LINK}\n`,
    });
    assert.deepEqual(
      resolved.redirects.map((r) => r.id),
      ["old", "temp", "gone", "aff"],
    );
    assert.equal(at(resolved.redirects, 3).destination, LINK);
    assert.equal(at(resolved.redirects, 0).destination, "/new/");
  });

  it("drops an affiliate rule whose variable is missing, empty or blank", () => {
    for (const env of [
      {},
      { NEXT_PUBLIC_CHECKOUT_URL_AFF: "" },
      { NEXT_PUBLIC_CHECKOUT_URL_AFF: "  " },
    ])
      assert.deepEqual(
        resolveEdgeRules(base(), env).redirects.map((r) => r.id),
        ["old", "temp", "gone"],
      );
  });

  it("throws, naming the variable and the rule, on a malformed link", () => {
    assert.throws(
      () =>
        resolveEdgeRules(base(), {
          NEXT_PUBLIC_CHECKOUT_URL_AFF: "http://x.y/",
        }),
      /edge-rules: NEXT_PUBLIC_CHECKOUT_URL_AFF must be a plain https:\/\/ affiliate link \(aff\)/,
    );
  });

  it("leaves headers byte-for-byte without analytics", () => {
    const rules = base();
    assert.equal(resolveEdgeRules(rules, {}).headers, rules.headers);
    assert.equal(
      resolveEdgeRules(rules, {
        NEXT_PUBLIC_PRODUCT_ANALYTICS_ENABLED: "false",
      }).headers,
      rules.headers,
    );
  });

  it("adds the analytics origin to connect-src of CSP headers that opt in, case-insensitively", () => {
    const env = {
      NEXT_PUBLIC_PRODUCT_ANALYTICS_ENABLED: "true",
      NEXT_PUBLIC_PRODUCT_ANALYTICS_API_ORIGIN: "https://api.example.com",
    };
    const rules = base();
    at(rules.headers, 1).headers["content-security-policy"] = CSP;
    const resolved = resolveEdgeRules(rules, env);
    const expected =
      "default-src 'self'; connect-src 'self' https://api.example.com; img-src 'self'";
    assert.equal(at(resolved.headers, 1).headers["Content-Security-Policy"], expected);
    assert.equal(at(resolved.headers, 1).headers["Content-Security-Policy-Report-Only"], expected);
    assert.equal(at(resolved.headers, 1).headers["content-security-policy"], expected);
    assert.deepEqual(resolved.headers[0], rules.headers[0]);
    assert.equal(at(rules.headers, 1).headers["Content-Security-Policy"], CSP);
  });

  it("does not touch other headers or rules that did not opt in", () => {
    const env = {
      NEXT_PUBLIC_PRODUCT_ANALYTICS_ENABLED: "true",
      NEXT_PUBLIC_PRODUCT_ANALYTICS_API_ORIGIN: "https://api.example.com",
    };
    const rules = base();
    at(rules.headers, 1).headers["X-Other"] = "connect-src 'self';";
    delete at(rules.headers, 1).productAnalyticsConnectOrigin;
    assert.deepEqual(resolveEdgeRules(rules, env).headers, rules.headers);
    at(rules.headers, 1).productAnalyticsConnectOrigin = false;
    assert.deepEqual(resolveEdgeRules(rules, env).headers, rules.headers);
    at(rules.headers, 1).productAnalyticsConnectOrigin = true;
    const resolved = resolveEdgeRules(rules, env);
    assert.equal(at(resolved.headers, 1).headers["X-Other"], "connect-src 'self';");
  });

  it("applies CSP_MODE and keeps the other top-level fields", () => {
    const resolved = resolveEdgeRules(base(), { CSP_MODE: "report-only" });
    assert.equal(resolved.canonicalHost, "example.com");
    assert.deepEqual(resolved.hsts, base().hsts);
    assert.ok("Content-Security-Policy-Report-Only" in at(resolved.headers, 1).headers);
  });
});

describe("applyCspMode", () => {
  const headers = base().headers;

  it("keeps enforcement for empty, blank, undefined and enforce", () => {
    for (const mode of [undefined, "", "  ", "enforce", " enforce "])
      assert.equal(applyCspMode(headers, mode), headers);
  });

  it("rejects anything else with the documented message", () => {
    for (const mode of ["report_only", "off", "Report-Only", "reportonly"])
      assert.throws(
        () => applyCspMode(headers, mode),
        /edge-rules: CSP_MODE must be empty, "enforce" or "report-only"/,
      );
  });

  it("renames only the enforcing CSP header and keeps values and other headers", () => {
    const out = applyCspMode(
      [
        {
          id: "x",
          source: "/",
          headers: {
            "content-security-policy": "A",
            "X-Frame": "B",
            "Content-Security-Policy-Report-Only": "C",
          },
        },
      ],
      " report-only ",
    );
    assert.deepEqual(at(out, 0).headers, {
      "Content-Security-Policy-Report-Only": "C",
      "X-Frame": "B",
    });
    assert.equal(at(out, 0).id, "x");
    assert.equal(at(out, 0).source, "/");
  });

  it("only matches the exact header name", () => {
    const out = applyCspMode(
      [
        {
          id: "x",
          source: "/",
          headers: {
            "X-Content-Security-Policy": "A",
            "Content-Security-Policy-X": "B",
          },
        },
      ],
      "report-only",
    );
    assert.deepEqual(at(out, 0).headers, {
      "X-Content-Security-Policy": "A",
      "Content-Security-Policy-X": "B",
    });
  });
});

describe("Next.js shapes", () => {
  it("toNextRedirects: www rules first, gone rules dropped, permanence defaults to true", () => {
    const rules = base();
    delete at(rules.redirects, 0).permanent;
    const resolved = resolveEdgeRules(rules, {
      NEXT_PUBLIC_CHECKOUT_URL_AFF: LINK,
    });
    assert.deepEqual(toNextRedirects(resolved), [
      {
        source: "/",
        has: [{ type: "host", value: "www.example.com" }],
        destination: "https://example.com",
        permanent: true,
      },
      {
        source: "/:path+",
        has: [{ type: "host", value: "www.example.com" }],
        destination: "https://example.com/:path+/",
        permanent: true,
      },
      { source: "/old/", destination: "/new/", permanent: true },
      { source: "/temp/", destination: "/t/", permanent: false },
      { source: "/aff/", destination: LINK, permanent: false },
    ]);
  });

  it("toNextRedirects: an unresolved destination is an empty string", () => {
    const rules = base();
    delete at(rules.redirects, 0).destination;
    assert.equal(
      at(toNextRedirects({ ...rules, redirects: [at(rules.redirects, 0)] }), 2).destination,
      "",
    );
  });

  it("toNextHeaders: HSTS first when enabled, then every rule as key/value pairs", () => {
    const rules = base();
    const out = toNextHeaders(rules);
    assert.deepEqual(out[0], {
      source: "/:path*",
      headers: [{ key: "Strict-Transport-Security", value: "max-age=300" }],
    });
    assert.deepEqual(out[1], {
      source: "/:path*",
      headers: [{ key: "X-A", value: "1" }],
    });
    assert.equal(out.length, 3);
    rules.hsts.enabled = false;
    const without = toNextHeaders(rules);
    assert.equal(without.length, 2);
    assert.equal(at(at(without, 0).headers, 0).key, "X-A");
  });

  it("hstsValue adds includeSubDomains only when set", () => {
    assert.equal(
      hstsValue({ enabled: true, maxAge: 63072000, includeSubDomains: true }),
      "max-age=63072000; includeSubDomains",
    );
    assert.equal(hstsValue({ enabled: true, maxAge: 0, includeSubDomains: false }), "max-age=0");
  });
});
