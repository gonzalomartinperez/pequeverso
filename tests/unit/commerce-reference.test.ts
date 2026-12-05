import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { products } from "../../config/products/index.ts";
import {
  REFERENCE_PATH,
  renderCommerceReference,
  runReference,
} from "../../tools/gen-commerce-reference.ts";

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

test("runReference writes the page, then --check passes, and fails once the file drifts", () => {
  const dir = mkdtempSync(join(tmpdir(), "pv-commerce-ref-"));
  const file = join(dir, "commerce-config.md");
  const log = console.log;
  const error = console.error;
  console.log = () => {};
  console.error = () => {};
  try {
    assert.equal(runReference([], file, products), 0);
    assert.equal(readFileSync(file, "utf8"), renderCommerceReference(products));
    assert.equal(runReference(["--check"], file, products), 0);
    writeFileSync(file, "stale\n");
    assert.equal(runReference(["--check"], file, products), 1);
  } finally {
    console.log = log;
    console.error = error;
    rmSync(dir, { recursive: true, force: true });
  }
});
