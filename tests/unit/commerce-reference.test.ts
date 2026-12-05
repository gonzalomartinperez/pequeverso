import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { products } from "../../config/products/index.ts";
import { REFERENCE_PATH, renderCommerceReference } from "../../tools/gen-commerce-reference.ts";

test("docs/reference/commerce-config.md matches the product registry", () => {
  const file = new URL(`../../${REFERENCE_PATH}`, import.meta.url);
  assert.equal(
    readFileSync(file, "utf8"),
    renderCommerceReference(products),
    "run: node tools/gen-commerce-reference.ts",
  );
});

test("the reference lists every product and prints no checkout URL", () => {
  const text = renderCommerceReference(products);
  for (const product of products) assert.ok(text.includes(`\`${product.slug}\``), product.slug);
  assert.doesNotMatch(text, /https?:\/\//);
});
