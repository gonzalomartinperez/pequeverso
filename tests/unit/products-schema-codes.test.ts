import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { grafismoFonetico as core } from "../../config/products/grafismo-fonetico.ts";
import { imprimeYJuega as offer } from "../../config/products/imprime-y-juega.ts";
import { RegistrySchema } from "../../config/products/schema.ts";

/** Each registry rule reports a Zod "custom" issue at the offending entry (consumers key on it). */
describe("registry rule issues are custom issues with a path", () => {
  const rules: [string, unknown, (string | number)[]][] = [
    ["duplicate slug", [core, { ...offer, slug: core.slug }], [1, "slug"]],
    ["duplicate code", [core, { ...offer, code: core.code }], [1, "code"]],
    [
      "page sum",
      [{ ...core, composition: { ...core.composition, pageCount: 400 } }, offer],
      [0, "resources"],
    ],
    [
      "thanks path",
      [{ ...core, funnel: { ...core.funnel, thanksPath: "/otro/gracias/" } }, offer],
      [0, "funnel", "thanksPath"],
    ],
    [
      "post-purchase offer",
      [{ ...core, funnel: { ...core.funnel, postPurchaseOffer: "missing" } }, offer],
      [0, "funnel", "postPurchaseOffer"],
    ],
    ["offer parent", [core, { ...offer, parent: "missing" }], [1, "parent"]],
    ["no core product", [offer], []],
  ];

  for (const [label, registry, path] of rules) {
    it(label, () => {
      const result = RegistrySchema.safeParse(registry);
      assert.equal(result.success, false);
      if (result.success) return;
      const issue = result.error.issues.find(
        (item) => JSON.stringify(item.path) === JSON.stringify(path) && item.message !== "",
      );
      assert.ok(issue, `no issue at ${JSON.stringify(path)}`);
      assert.equal(issue.code, "custom");
      for (const item of result.error.issues) assert.equal(item.code, "custom", item.message);
    });
  }
});
