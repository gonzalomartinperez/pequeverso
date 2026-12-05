// M5-9 spike (ADR-0014): inventories the executable inline scripts of an assembled site and the
// hash sources a per-route `script-src` would need. Read-only; prints a JSON summary.
//   SITE_DIR=site node tools/csp-hash-spike.ts
import { readFileSync } from "node:fs";
import { type InlineScript, inlineScripts, summarise } from "./lib/inline-script-hashes.ts";
import { layoutFor, listRoutePages, missingLayout } from "./lib/site-layout.ts";

const layout = layoutFor(process.cwd(), process.env);
const missing = missingLayout(layout, "csp-hash-spike");
if (missing) {
  console.error(missing);
  process.exit(1);
}
const perPage = new Map<string, InlineScript[]>();
for (const page of listRoutePages(layout))
  perPage.set(page.name, inlineScripts(readFileSync(page.file, "utf8")));
const summary = summarise(perPage);
const byKind: Record<string, number> = {};
for (const scripts of perPage.values())
  for (const script of scripts) byKind[script.kind] = (byKind[script.kind] ?? 0) + 1;
console.log(JSON.stringify({ ...summary, byKind }, null, 2));
