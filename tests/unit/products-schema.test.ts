import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { grafismoFonetico as core } from "../../config/products/grafismo-fonetico.ts";
import { imprimeYJuega as offer } from "../../config/products/imprime-y-juega.ts";
import { mediaSequence, ProductSchema, RegistrySchema } from "../../config/products/schema.ts";

type Json = Record<string, unknown>;

/** A deep copy of a real product with `change` applied, parsed alone (no registry rules). */
function parse(base: object, change: (draft: Json) => void) {
  const draft = structuredClone(base) as Json;
  change(draft);
  return ProductSchema.safeParse(draft);
}

const section = (draft: Json, key: string): Json => draft[key] as Json;
const first = (draft: Json, key: string): Json => (draft[key] as Json[])[0] as Json;

function rejects(base: object, label: string, change: (draft: Json) => void): void {
  assert.equal(parse(base, change).success, false, `should reject: ${label}`);
}

function accepts(base: object, label: string, change: (draft: Json) => void): void {
  const result = parse(base, change);
  assert.ok(
    result.success,
    `should accept: ${label} ${result.success ? "" : result.error.message}`,
  );
}

describe("product schema: the real products are valid", () => {
  it("parses both", () => {
    assert.ok(ProductSchema.safeParse(core).success);
    assert.ok(ProductSchema.safeParse(offer).success);
  });

  it("rejects an unknown kind and a non-object", () => {
    rejects(core, "kind", (d) => (d.kind = "bundle"));
    rejects(core, "no kind", (d) => delete d.kind);
    assert.equal(ProductSchema.safeParse(null).success, false);
  });
});

describe("product schema: identifiers", () => {
  const slugs: [string, boolean][] = [
    ["a", true],
    ["a-b-9", true],
    ["0", true],
    ["", false],
    ["A", false],
    ["a b", false],
    ["a_b", false],
    ["a!", false],
    ["!a", false],
    ["a/b", false],
    ["\na", false],
  ];
  for (const [value, ok] of slugs) {
    it(`slug ${JSON.stringify(value)} is ${ok ? "accepted" : "rejected"}`, () => {
      assert.equal(parse(offer, (d) => (d.slug = value)).success, ok);
    });
    it(`parent ${JSON.stringify(value)} is ${ok ? "accepted" : "rejected"}`, () => {
      assert.equal(parse(offer, (d) => (d.parent = value)).success, ok);
    });
    it(`resource id ${JSON.stringify(value)} is ${ok ? "accepted" : "rejected"}`, () => {
      assert.equal(parse(offer, (d) => (first(d, "resources").id = value)).success, ok);
    });
  }

  const codes: [string, boolean][] = [
    ["a", true],
    ["abc123", true],
    ["", false],
    ["A", false],
    ["a-b", false],
    ["a!", false],
    ["!a", false],
    ["a b", false],
  ];
  for (const [value, ok] of codes) {
    it(`code ${JSON.stringify(value)} is ${ok ? "accepted" : "rejected"}`, () => {
      assert.equal(parse(offer, (d) => (d.code = value)).success, ok);
    });
    it(`sckPrefix ${JSON.stringify(value)} is ${ok ? "accepted" : "rejected"}`, () => {
      assert.equal(parse(core, (d) => (section(d, "checkout").sckPrefix = value)).success, ok);
    });
  }

  it("sckPrefix is at most six characters", () => {
    accepts(core, "six", (d) => (section(d, "checkout").sckPrefix = "abcdef"));
    rejects(core, "seven", (d) => (section(d, "checkout").sckPrefix = "abcdefg"));
  });

  const envKeys: [string, boolean][] = [
    ["NEXT_PUBLIC_X", true],
    ["NEXT_PUBLIC_A1_B2", true],
    ["NEXT_PUBLIC_", false],
    ["NEXT_PUBLIC_a", false],
    ["NEXT_PUBLIC_A-B", false],
    ["XNEXT_PUBLIC_A", false],
    ["next_public_a", false],
    ["PUBLIC_A", false],
    ["NEXT_PUBLIC_A!", false],
    ["", false],
  ];
  for (const [value, ok] of envKeys) {
    it(`envKey ${JSON.stringify(value)} is ${ok ? "accepted" : "rejected"}`, () => {
      assert.equal(parse(core, (d) => (section(d, "checkout").envKey = value)).success, ok);
    });
  }

  it("thanksPath must be /<slug>/gracias/ with a single slug segment", () => {
    for (const bad of ["", "/gracias/", "/a/gracias", "a/gracias/", "/A/gracias/", "/a/b/gracias/"])
      rejects(core, bad, (d) => (section(d, "funnel").thanksPath = bad));
    rejects(core, "prefix", (d) => (section(d, "funnel").thanksPath = "x/a/gracias/"));
    rejects(core, "suffix", (d) => (section(d, "funnel").thanksPath = "/a/gracias/x"));
    accepts(core, "ok", (d) => (section(d, "funnel").thanksPath = "/a-1/gracias/"));
  });

  it("postPurchaseOffer is a slug, or absent", () => {
    rejects(core, "bad", (d) => (section(d, "funnel").postPurchaseOffer = "Bad Slug"));
    accepts(core, "absent", (d) => delete section(d, "funnel").postPurchaseOffer);
  });
});

describe("product schema: text, numbers and dates", () => {
  it("required text fields are non-empty", () => {
    for (const key of ["name", "shortName"]) rejects(core, key, (d) => (d[key] = ""));
    rejects(core, "checkoutTitle", (d) => (d.checkoutTitle = ""));
    accepts(core, "no checkoutTitle", (d) => delete d.checkoutTitle);
    rejects(core, "ageRange", (d) => (section(d, "composition").ageRange = ""));
    rejects(core, "seo.title", (d) => (section(d, "seo").title = ""));
    rejects(core, "seo.description", (d) => (section(d, "seo").description = ""));
    rejects(core, "offer", (d) => (section(d, "checkout").offer = ""));
    for (const key of ["title", "pagesLabel", "description"])
      rejects(core, `resource ${key}`, (d) => (first(d, "resources")[key] = ""));
  });

  it("prices are positive and in whole cents", () => {
    accepts(core, "list 10", (d) => (section(d, "pricing").list = 10));
    accepts(core, "list 0.01", (d) => (section(d, "pricing").list = 0.01));
    for (const bad of [0, -1, 14.999, 0.001, Number.NaN, "14.99"])
      rejects(core, `list ${String(bad)}`, (d) => (section(d, "pricing").list = bad));
    for (const key of ["upsell", "downsell"]) {
      rejects(offer, key, (d) => (section(d, "pricing")[key] = 0));
      rejects(offer, key, (d) => (section(d, "pricing")[key] = 1.234));
      rejects(offer, key, (d) => delete section(d, "pricing")[key]);
    }
  });

  it("composition counts are positive integers; visibleResources is optional", () => {
    for (const key of ["pdfCount", "pageCount", "visibleResources"]) {
      rejects(offer, `${key} 0`, (d) => (section(d, "composition")[key] = 0));
      rejects(offer, `${key} -1`, (d) => (section(d, "composition")[key] = -1));
      rejects(offer, `${key} 1.5`, (d) => (section(d, "composition")[key] = 1.5));
      accepts(offer, `${key} 1`, (d) => (section(d, "composition")[key] = 1));
    }
    accepts(offer, "no visibleResources", (d) => delete section(d, "composition").visibleResources);
    rejects(offer, "no pdfCount", (d) => delete section(d, "composition").pdfCount);
    rejects(offer, "no pageCount", (d) => delete section(d, "composition").pageCount);
  });

  it("resource pages are a positive integer or null, never absent", () => {
    accepts(core, "null", (d) => (first(d, "resources").pages = null));
    accepts(core, "1", (d) => (first(d, "resources").pages = 1));
    rejects(core, "0", (d) => (first(d, "resources").pages = 0));
    rejects(core, "1.5", (d) => (first(d, "resources").pages = 1.5));
    rejects(core, "absent", (d) => delete first(d, "resources").pages);
    accepts(core, "embedded", (d) => (first(d, "resources").embedded = true));
    rejects(core, "embedded text", (d) => (first(d, "resources").embedded = "yes"));
  });

  it("resources need at least one entry", () => {
    rejects(core, "empty", (d) => (d.resources = []));
  });

  it("seo priority is between 0 and 1 inclusive", () => {
    for (const ok of [0, 0.5, 1]) accepts(core, `${ok}`, (d) => (section(d, "seo").priority = ok));
    for (const bad of [-0.01, 1.01, 2])
      rejects(core, `${bad}`, (d) => (section(d, "seo").priority = bad));
  });

  it("indexable pages need a real review date; non-indexable may omit it", () => {
    assert.equal(core.seo.index, true);
    rejects(core, "missing", (d) => delete section(d, "seo").lastReviewed);
    for (const bad of ["nope", "2026-02-30", "2026-13-01", "20260101", "2026-1-1", ""])
      rejects(core, bad, (d) => (section(d, "seo").lastReviewed = bad));
    accepts(core, "leap day", (d) => (section(d, "seo").lastReviewed = "2028-02-29"));
    accepts(offer, "omitted", (d) => delete section(d, "seo").lastReviewed);
    accepts(offer, "valid", (d) => (section(d, "seo").lastReviewed = "2026-01-31"));
    rejects(offer, "invalid", (d) => (section(d, "seo").lastReviewed = "2026-02-30"));
    rejects(offer, "index text", (d) => (section(d, "seo").index = "false"));
  });
});

describe("product schema: media, checkout and kind-specific fields", () => {
  it("media lists: pages and cards need entries, videos may be empty, og is optional", () => {
    rejects(core, "pageIds", (d) => (section(d, "media").pageIds = []));
    rejects(core, "cards", (d) => (section(d, "media").cards = []));
    accepts(core, "videoIds", (d) => (section(d, "media").videoIds = []));
    accepts(core, "no og", (d) => delete section(d, "media").og);
    rejects(core, "bad og", (d) => (section(d, "media").og = "nope"));
    rejects(core, "bad page id", (d) => (section(d, "media").pageIds = ["nope"]));
    rejects(core, "bad card", (d) => (section(d, "media").cards = ["nope"]));
    rejects(core, "bad video", (d) => (section(d, "media").videoIds = ["nope"]));
    rejects(core, "no hero", (d) => delete section(d, "media").hero);
    rejects(core, "bad resource card", (d) => (first(d, "resources").card = "nope"));
  });

  it("an unknown media id names itself and where to declare it", () => {
    const result = parse(core, (d) => (section(d, "media").hero = "ghost.id"));
    assert.equal(result.success, false);
    assert.match(
      result.error?.issues[0]?.message ?? "",
      /unknown media id "ghost\.id" \(declare it in tools\/media\/sources\.json\)/,
    );
  });

  it("core products need both scene ids and valid checkout fields", () => {
    rejects(core, "no scenes", (d) => delete section(d, "media").scenes);
    rejects(core, "no problem scene", (d) => delete section(section(d, "media"), "scenes").problem);
    rejects(
      core,
      "no credibility scene",
      (d) => delete section(section(d, "media"), "scenes").credibility,
    );
    rejects(core, "bad scene", (d) => (section(section(d, "media"), "scenes").problem = "nope"));
    rejects(core, "no pricing", (d) => delete d.pricing);
    rejects(core, "no checkout", (d) => delete d.checkout);
    rejects(core, "no funnel", (d) => delete d.funnel);
    rejects(core, "no copy", (d) => delete d.copy);
    rejects(core, "null copy", (d) => (d.copy = null));
    rejects(core, "string copy", (d) => (d.copy = "text"));
    accepts(core, "empty copy object", (d) => (d.copy = {}));
  });

  it("checkout url is empty or an absolute URL", () => {
    accepts(core, "empty", (d) => (section(d, "checkout").url = ""));
    accepts(core, "https", (d) => (section(d, "checkout").url = "https://pay.example/x?y=1"));
    rejects(core, "relative", (d) => (section(d, "checkout").url = "/checkout"));
    rejects(core, "text", (d) => (section(d, "checkout").url = "not a url"));
  });

  it("offers need the widget decision, a parent, both prices and copy", () => {
    rejects(offer, "decision", (d) => (d.decision = "link"));
    rejects(offer, "no decision", (d) => delete d.decision);
    rejects(offer, "no parent", (d) => delete d.parent);
    rejects(offer, "no copy", (d) => delete d.copy);
    rejects(offer, "null copy", (d) => (d.copy = null));
    rejects(offer, "no pricing", (d) => delete d.pricing);
  });

  it("offers do not require the core-only fields", () => {
    assert.equal("checkout" in offer, false);
    assert.ok(ProductSchema.safeParse(offer).success);
  });
});

describe("registry schema: refinements and their messages", () => {
  const issues = (registry: unknown) => {
    const result = RegistrySchema.safeParse(registry);
    return result.success ? [] : result.error.issues.map((i) => [i.path, i.message] as const);
  };

  it("accepts the registry in any order, resolving links both ways", () => {
    assert.deepEqual(issues([core, offer]), []);
    assert.deepEqual(issues([offer, core]), []);
  });

  it("rejects an empty registry", () => {
    assert.equal(RegistrySchema.safeParse([]).success, false);
  });

  it("reports duplicate slug and code on the later entry only", () => {
    const duplicates = (registry: unknown) =>
      issues(registry).filter(([, message]) => message.startsWith("duplicate"));
    assert.deepEqual(duplicates([core, { ...offer, slug: core.slug }]), [
      [[1, "slug"], "duplicate slug"],
    ]);
    assert.deepEqual(duplicates([core, { ...offer, code: core.code }]), [
      [[1, "code"], "duplicate code"],
    ]);
  });

  it("reports the page-sum mismatch with both numbers and counts null pages as zero", () => {
    const wrong = {
      ...core,
      composition: { ...core.composition, pageCount: 400 },
    };
    assert.deepEqual(issues([wrong, offer]), [
      [
        [0, "resources"],
        `resource pages sum to ${core.composition.pageCount}, composition declares 400`,
      ],
    ]);
    const nulled = {
      ...offer,
      resources: offer.resources.map((r, i) => (i === 0 ? { ...r, pages: null } : r)),
    };
    const sum = nulled.resources.reduce((total, r) => total + (r.pages ?? 0), 0);
    assert.notEqual(sum, offer.composition.pageCount);
    assert.deepEqual(issues([core, nulled]), [
      [
        [1, "resources"],
        `resource pages sum to ${sum}, composition declares ${offer.composition.pageCount}`,
      ],
    ]);
    const adjusted = {
      ...nulled,
      composition: { ...nulled.composition, pageCount: sum },
    };
    assert.deepEqual(issues([core, adjusted]), []);
  });

  it("requires a core product", () => {
    assert.deepEqual(issues([offer]), [
      [[0, "parent"], '"grafismo-fonetico" is not a core product in the registry'],
      [[], "the registry needs at least one core product"],
    ]);
  });

  it("checks the thanks path against the slug", () => {
    const wrong = {
      ...core,
      funnel: { ...core.funnel, thanksPath: "/otro/gracias/" },
    };
    assert.deepEqual(issues([wrong, offer]), [
      [
        [0, "funnel", "thanksPath"],
        "thanks page is served at /<slug>/gracias/ (src/app/[product]/gracias)",
      ],
    ]);
  });

  it("the post-purchase offer must exist and be an offer, not another core product", () => {
    const missing = {
      ...core,
      funnel: { ...core.funnel, postPurchaseOffer: "missing" },
    };
    assert.deepEqual(issues([missing, offer]), [
      [
        [0, "funnel", "postPurchaseOffer"],
        '"missing" is not a post-purchase offer in the registry',
      ],
    ]);
    const self = {
      ...core,
      funnel: { ...core.funnel, postPurchaseOffer: core.slug },
    };
    assert.equal(issues([self, offer]).length, 1);
    assert.deepEqual(
      issues([{ ...core, funnel: { thanksPath: core.funnel.thanksPath } }, offer]),
      [],
    );
  });

  it("an offer's parent must be a core product, not itself or another offer", () => {
    const missing = { ...offer, parent: "missing" };
    assert.deepEqual(issues([core, missing]), [
      [[1, "parent"], '"missing" is not a core product in the registry'],
    ]);
    assert.equal(issues([core, { ...offer, parent: offer.slug }]).length, 1);
  });
});

describe("mediaSequence", () => {
  it("numbers from 01 with a zero-padded two-digit suffix", () => {
    assert.deepEqual(mediaSequence("pack.page", 3), [
      "pack.page.01",
      "pack.page.02",
      "pack.page.03",
    ]);
    assert.equal(mediaSequence("p", 12)[9], "p.10");
    assert.equal(mediaSequence("p", 12).at(-1), "p.12");
    assert.deepEqual(mediaSequence("p", 0), []);
  });
});
