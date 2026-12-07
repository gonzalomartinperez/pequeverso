import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  affiliatePurchasePath,
  applyLinkPolicy,
  approvedSourceUrl,
  externalUrl,
  type LinkPolicy,
  storefrontPath,
  storefrontUrl,
} from "../../../src/features/assistant/domain/links.ts";
import type { Message, Product, Resource } from "../../../src/features/assistant/domain/models.ts";

const policy: LinkPolicy = {
  storefrontOrigin: "https://pequeverso.com",
  linkHosts: ["consumer.hotmart.com"],
};

const image = (url: string) => ({ url, width: 4, height: 3, alt: "alt" });

const product = (overrides: Partial<Product> = {}): Product => ({
  id: "p",
  name: "P",
  summary: "S",
  ageRange: "3 a 7",
  url: "https://pequeverso.com/p/",
  purchaseUrl: "https://pequeverso.com/p/#comprar",
  image: image("https://pequeverso.com/media/p.webp"),
  price: null,
  ...overrides,
});

const resource = (overrides: Partial<Resource> = {}): Resource => ({
  id: "r",
  productId: "p",
  title: "R",
  pages: 3,
  description: "D",
  image: image("https://pequeverso.com/media/r.webp"),
  ...overrides,
});

const message = (overrides: Partial<Message>): Message => ({
  id: "a",
  role: "assistant",
  content: "",
  language: "es",
  createdAt: "2026-09-27T12:00:00Z",
  products: [],
  resources: [],
  links: [],
  sources: [],
  followUps: [],
  notices: [],
  ...overrides,
});

describe("parse guards", () => {
  it("rejects every control character, DEL and backslash, but not printable text", () => {
    for (const code of [0x00, 0x09, 0x0a, 0x1f, 0x7f, 0x5c]) {
      const url = `https://pequeverso.com/ok${String.fromCharCode(code)}x`;
      assert.equal(storefrontUrl(url, policy), null, `0x${code.toString(16)}`);
      assert.equal(externalUrl(url, policy), null, `0x${code.toString(16)}`);
    }
    assert.equal(
      storefrontUrl("https://pequeverso.com/ok x", policy),
      "https://pequeverso.com/ok%20x",
    );
    assert.equal(storefrontUrl("https://pequeverso.com/ok!", policy), "https://pequeverso.com/ok!");
  });

  it("accepts a 2048 character URL and rejects 2049", () => {
    const base = "https://pequeverso.com/";
    const at = (length: number) => base + "a".repeat(length - base.length);
    assert.equal(storefrontUrl(at(2048), policy), at(2048));
    assert.equal(storefrontUrl(at(2049), policy), null);
    assert.equal(storefrontUrl(at(5000), policy), null);
  });

  it("only parses real strings, never URL objects or objects with toString", () => {
    const real = "https://pequeverso.com/ok";
    const objects: unknown[] = [
      new URL(real),
      { toString: () => real },
      { href: real },
      12,
      null,
      undefined,
    ];
    for (const value of objects) {
      assert.equal(storefrontUrl(value as unknown as string, policy), null);
      assert.equal(externalUrl(value as unknown as string, policy), null);
    }
  });

  it("rejects credentials whether the user, the password or both are present", () => {
    for (const url of [
      "https://user@pequeverso.com/",
      "https://:secret@pequeverso.com/",
      "https://user:secret@pequeverso.com/",
    ]) {
      assert.equal(storefrontUrl(url, policy), null, url);
      assert.equal(storefrontPath(url, policy), null, url);
    }
    assert.equal(externalUrl("https://user@consumer.hotmart.com/", policy), null);
    assert.equal(externalUrl("https://:secret@consumer.hotmart.com/", policy), null);
  });
});

describe("affiliatePurchasePath", () => {
  const withPaths: LinkPolicy = {
    ...policy,
    affiliatePurchasePaths: ["/go/kit/"],
  };

  it("returns only the configured clean redirect path", () => {
    assert.equal(affiliatePurchasePath("https://pequeverso.com/go/kit/", withPaths), "/go/kit/");
    assert.equal(affiliatePurchasePath("https://pequeverso.com/go/kit/?utm=1", withPaths), null);
    assert.equal(affiliatePurchasePath("https://pequeverso.com/go/kit/#x", withPaths), null);
    assert.equal(affiliatePurchasePath("https://pequeverso.com/go/other/", withPaths), null);
    assert.equal(affiliatePurchasePath("https://evil.example/go/kit/", withPaths), null);
  });

  it("is closed when no paths are configured", () => {
    assert.equal(affiliatePurchasePath("https://pequeverso.com/go/kit/", policy), null);
    assert.equal(
      affiliatePurchasePath("https://pequeverso.com/go/kit/", {
        ...policy,
        affiliatePurchasePaths: [],
      }),
      null,
    );
  });

  it("gates affiliate products on the redirect path and core products on the storefront", () => {
    const safe = applyLinkPolicy(
      message({
        products: [
          product({
            id: "aff-ok",
            kind: "affiliate",
            purchaseUrl: "https://pequeverso.com/go/kit/",
          }),
          product({
            id: "aff-hash",
            kind: "affiliate",
            purchaseUrl: "https://pequeverso.com/go/kit/#x",
          }),
          product({
            id: "aff-other",
            kind: "affiliate",
            purchaseUrl: "https://pequeverso.com/p/#comprar",
          }),
          product({ id: "core", kind: "core" }),
        ],
      }),
      withPaths,
    );
    assert.deepEqual(
      safe.products.map((p) => p.id),
      ["aff-ok", "core"],
    );
  });
});

describe("approvedSourceUrl", () => {
  const approved = [
    "https://help.example.com/es/article/1",
    "http://help.example.com/es/article/2",
    "https://help.example.com:8443/es/article/3",
    "https://help.example.com/es/article/4?x=1",
    "https://help.example.com/es/article/5#frag",
    "https://help.example.com",
    "https://help.example.com/a b",
  ];
  const p: LinkPolicy = { ...policy, approvedSourceUrls: approved };

  it("approves only an exact, normalized, https, plain approved article", () => {
    assert.equal(approvedSourceUrl(approved[0] as string, p), approved[0]);
    for (const url of approved.slice(1)) assert.equal(approvedSourceUrl(url, p), null, url);
    assert.equal(approvedSourceUrl("https://help.example.com/es/article/9", p), null);
    assert.equal(approvedSourceUrl("https://help.example.com/es/article/1", policy), null);
  });

  it("returns null for strings that are not URLs", () => {
    for (const value of ["", "not a url", "%%%", "/es/article/1"])
      assert.equal(approvedSourceUrl(value, { ...p, approvedSourceUrls: [value] }), null, value);
  });

  it("lets externalUrl follow the same rule", () => {
    assert.equal(externalUrl(approved[0] as string, p), approved[0]);
    for (const url of approved.slice(1)) assert.equal(externalUrl(url, p), null, url);
  });
});

describe("applyLinkPolicy keeps what is safe, intact", () => {
  it("keeps a storefront product image with all its fields and drops a foreign one", () => {
    const safe = applyLinkPolicy(
      message({
        products: [
          product({ id: "own" }),
          product({
            id: "foreign",
            image: image("https://evil.example/x.png"),
          }),
          product({ id: "none", image: null }),
        ],
      }),
      policy,
    );
    assert.deepEqual(safe.products[0]?.image, image("https://pequeverso.com/media/p.webp"));
    assert.equal(safe.products[1]?.image, null);
    assert.equal(safe.products[2]?.image, null);
  });

  it("applies the image rule to resources and keeps the rest of each resource", () => {
    const safe = applyLinkPolicy(
      message({
        resources: [
          resource(),
          resource({
            id: "foreign",
            image: image("https://evil.example/r.png"),
          }),
          resource({ id: "none", image: null }),
        ],
      }),
      policy,
    );
    assert.deepEqual(safe.resources, [
      resource(),
      resource({ id: "foreign", image: null }),
      resource({ id: "none", image: null }),
    ]);
  });

  it("normalizes allowed link and source URLs and keeps their ids and labels", () => {
    const safe = applyLinkPolicy(
      message({
        links: [{ id: "l", label: "Soporte", url: "https://consumer.hotmart.com" }],
        sources: [{ id: "s", title: "Fuente", url: "https://pequeverso.com" }],
      }),
      policy,
    );
    assert.deepEqual(safe.links, [
      { id: "l", label: "Soporte", url: "https://consumer.hotmart.com/" },
    ]);
    assert.deepEqual(safe.sources, [{ id: "s", title: "Fuente", url: "https://pequeverso.com/" }]);
  });
});
