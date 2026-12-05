import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { hashSource, inlineScripts, summarise } from "../../tools/lib/inline-script-hashes.ts";

const page = (...scripts: string[]) => `<html><head>${scripts.join("")}</head></html>`;

test("only executable inline scripts are inventoried", () => {
  const html = page(
    '<script src="/a.js" async=""></script>',
    '<script type="application/ld+json">{"@type":"Product"}</script>',
    '<script>self.__next_f.push([1,"x"])</script>',
    '<script type="module">import("/x.js")</script>',
    "<script>  </script>",
    "<script>window.dataLayer=[]</script>",
  );
  const found = inlineScripts(html);
  assert.deepEqual(
    found.map((script) => script.kind),
    ["flight", "other", "other"],
  );
  assert.equal(found[0]?.hash, hashSource('self.__next_f.push([1,"x"])'));
});

test("a sha256 source is the base64 digest of the exact content", () => {
  assert.equal(hashSource(""), "'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='");
});

test("the summary separates hashes shared by every page from route-specific ones", () => {
  const a = { hash: "'sha256-a'", length: 1, kind: "other" as const };
  const b = { hash: "'sha256-b'", length: 1, kind: "flight" as const };
  const c = { hash: "'sha256-c'", length: 1, kind: "flight" as const };
  const summary = summarise(
    new Map([
      ["index.html", [a, b]],
      ["x/index.html", [a, c, c]],
    ]),
  );
  assert.deepEqual(summary, {
    pages: 2,
    distinct: 3,
    shared: 1,
    perRoute: { "index.html": 2, "x/index.html": 2 },
  });
});

test("an end tag with trailing whitespace still closes the script", () => {
  const found = inlineScripts("<script>window.a=1</script ><script>window.b=2</script\t\n bar>");
  assert.equal(found.length, 2);
});

test("the spike reports a site's routes, and refuses a missing site", async () => {
  const { run } = await import("../../tools/csp-hash-spike.ts");
  const root = mkdtempSync(join(tmpdir(), "pv-csp-spike-"));
  try {
    const app = join(root, ".next/server/app");
    mkdirSync(join(app, "x"), { recursive: true });
    writeFileSync(
      join(app, "index.html"),
      "<html><script>self.__next_f.push([1,1])</script></html>",
    );
    writeFileSync(join(app, "x.html"), "<html><script>self.__next_f.push([1,2])</script></html>");
    const result = run(root, { SITE_DIR: root });
    assert.ok("report" in result);
    assert.equal(result.report.pages, 2);
    assert.equal(result.report.distinct, 2);
    assert.deepEqual(result.report.byKind, { flight: 2 });
    const missing = run(root, { SITE_DIR: join(root, "nope") });
    assert.ok("error" in missing);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
