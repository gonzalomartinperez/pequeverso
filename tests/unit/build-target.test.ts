import assert from "node:assert/strict";
import { test } from "node:test";
import { isHostingerNodeBuilder } from "../../tools/lib/build-target.ts";

test("Hostinger's Node builder is recognised by a working directory under /hbuilds/", () => {
  assert.ok(isHostingerNodeBuilder("/home/u1/domains/pequeverso.com/hbuilds/source/repository"));
  assert.ok(isHostingerNodeBuilder("C:\\hosting\\hbuilds\\source"));
});

test("local and CI working directories are not Hostinger's builder", () => {
  assert.ok(!isHostingerNodeBuilder("/home/dev/pequeverso"));
  assert.ok(!isHostingerNodeBuilder("C:\\work\\pequeverso"));
});
