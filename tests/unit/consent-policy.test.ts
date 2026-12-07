import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CONSENT_KEY,
  CONSENT_VERSION,
  cookieHeaderGrantsMarketing,
  createConsentGate,
  explicitGrant,
  parseConsentCookie,
  parseConsentState,
} from "../../src/features/consent/domain/policy.ts";

const NOW = Date.parse("2026-12-01T00:00:00.000Z");
const FRESH = "2026-11-30T00:00:00.000Z";
const grant = (updatedAt: unknown = FRESH, extra: object = {}) => ({
  version: CONSENT_VERSION,
  analytics: true,
  marketing: false,
  updatedAt,
  ...extra,
});

describe("parseConsentState", () => {
  it("returns null for JSON null and other non-object documents without throwing", () => {
    for (const raw of ["null", "5", '"text"', "true"])
      assert.equal(parseConsentState(raw), null, raw);
  });

  it("requires boolean analytics and marketing, each on its own", () => {
    const raw = (analytics: unknown, marketing: unknown) =>
      JSON.stringify({
        version: CONSENT_VERSION,
        analytics,
        marketing,
        updatedAt: FRESH,
      });
    assert.equal(parseConsentState(raw("yes", true)), null);
    assert.equal(parseConsentState(raw(true, "yes")), null);
    assert.equal(parseConsentState(raw(true, undefined)), null);
    assert.deepEqual(parseConsentState(raw(true, false)), {
      version: CONSENT_VERSION,
      analytics: true,
      marketing: false,
      updatedAt: FRESH,
    });
  });

  it("keeps a string updatedAt and falls back to an empty string otherwise", () => {
    const parse = (updatedAt: unknown) =>
      parseConsentState(
        JSON.stringify({
          version: CONSENT_VERSION,
          analytics: false,
          marketing: false,
          updatedAt,
        }),
      )?.updatedAt;
    assert.equal(parse(FRESH), FRESH);
    assert.equal(parse(1_700_000_000_000), "");
    assert.equal(parse(null), "");
    assert.equal(parse(undefined), "");
  });

  it("rejects another version", () => {
    assert.equal(
      parseConsentState(
        JSON.stringify({
          version: CONSENT_VERSION - 1,
          analytics: true,
          marketing: true,
        }),
      ),
      null,
    );
  });
});

describe("consent cookie", () => {
  it("reads only the exact serializer output of the current version", () => {
    assert.deepEqual(parseConsentCookie(`a1m0.v${CONSENT_VERSION}`), {
      analytics: true,
      marketing: false,
    });
    for (const bad of [
      `a1m0.v0${CONSENT_VERSION}`,
      `a1m0.v${CONSENT_VERSION}0`,
      `a2m0.v${CONSENT_VERSION}`,
      `a1m0.v${CONSENT_VERSION + 1}`,
      `xa1m0.v${CONSENT_VERSION}`,
      `a1m0.v${CONSENT_VERSION}x`,
    ])
      assert.equal(parseConsentCookie(bad), null, bad);
  });

  it("grants marketing only for exactly one well-formed consent cookie", () => {
    const ok = `${CONSENT_KEY}=a0m1.v${CONSENT_VERSION}`;
    assert.equal(cookieHeaderGrantsMarketing(ok), true);
    assert.equal(cookieHeaderGrantsMarketing(`other=1; ${ok} ; x=y`), true);
    assert.equal(cookieHeaderGrantsMarketing(undefined), false);
    assert.equal(cookieHeaderGrantsMarketing(""), false);
    assert.equal(cookieHeaderGrantsMarketing(`${CONSENT_KEY}=a1m0.v${CONSENT_VERSION}`), false);
    assert.equal(cookieHeaderGrantsMarketing(`${ok}; ${ok}`), false);
  });

  it("ignores pairs that only look like the consent cookie", () => {
    const ok = `${CONSENT_KEY}=a0m1.v${CONSENT_VERSION}`;
    // A name without "=" whose last character is dropped must not count as a second cookie.
    assert.equal(cookieHeaderGrantsMarketing(`${CONSENT_KEY}x; ${ok}`), true);
    assert.equal(cookieHeaderGrantsMarketing(`x${CONSENT_KEY}=a0m1.v${CONSENT_VERSION}`), false);
    assert.equal(cookieHeaderGrantsMarketing(`=${ok}`), false);
  });
});

describe("explicitGrant", () => {
  it("accepts a fresh current-version analytics grant", () => {
    assert.equal(explicitGrant(grant(), NOW), true);
  });

  it("rejects missing, non-object and malformed values", () => {
    for (const value of [null, undefined, 0, "", "grant", 5, true])
      assert.equal(explicitGrant(value, NOW), false, String(value));
    assert.equal(explicitGrant(grant(FRESH, { version: CONSENT_VERSION - 1 }), NOW), false);
    assert.equal(explicitGrant(grant(FRESH, { analytics: false }), NOW), false);
    assert.equal(explicitGrant(grant(FRESH, { analytics: "true" }), NOW), false);
    assert.equal(explicitGrant({ ...grant(), updatedAt: undefined }, NOW), false);
    assert.equal(explicitGrant(grant(0), NOW), false);
    assert.equal(explicitGrant(grant("not a date"), NOW), false);
    assert.equal(explicitGrant(grant("2026-11-30"), NOW), false, "non-canonical timestamp");
    assert.equal(explicitGrant(grant(FRESH), Number.NaN), false);
  });

  it("enforces the 180 day window and rejects future timestamps", () => {
    const day = 86_400_000;
    const at = (ms: number) => new Date(ms).toISOString();
    assert.equal(explicitGrant(grant(at(NOW - 179 * day)), NOW), true);
    assert.equal(explicitGrant(grant(at(NOW - 180 * day)), NOW), false);
    assert.equal(explicitGrant(grant(at(NOW)), NOW), true);
    assert.equal(explicitGrant(grant(at(NOW + 1)), NOW), false);
  });
});

describe("createConsentGate", () => {
  it("tolerates any previous value when withdrawing", () => {
    for (const previous of [undefined, null, "text", 5, {}, { updatedAt: FRESH }]) {
      const gate = createConsentGate();
      gate.withdraw(previous);
      assert.equal(gate.allows(grant(), NOW), false);
    }
  });

  it("allows a fresh grant until withdrawn", () => {
    const gate = createConsentGate();
    assert.equal(gate.allows(grant(), NOW), true);
    assert.equal(gate.allows(grant(FRESH, { analytics: false }), NOW), false);
    gate.withdraw(grant());
    assert.equal(gate.allows(grant(), NOW), false);
  });

  it("reopens only for a newer grant that was really persisted", () => {
    const next = "2026-11-30T12:00:00.000Z";
    const gate = createConsentGate();
    gate.withdraw(grant());
    // The same grant that was revoked never comes back.
    gate.persisted(grant(), grant(), NOW);
    assert.equal(gate.allows(grant(), NOW), false);
    // A new grant whose stored copy is stale, invalid or different stays closed.
    gate.persisted(grant(next), grant(FRESH), NOW);
    gate.persisted(grant(next), grant(next, { analytics: false }), NOW);
    gate.persisted(grant(next, { analytics: false }), grant(next), NOW);
    assert.equal(gate.allows(grant(next), NOW), false);
    // Persisted and read back identically: allowed again.
    gate.persisted(grant(next), grant(next), NOW);
    assert.equal(gate.allows(grant(next), NOW), true);
  });
});
