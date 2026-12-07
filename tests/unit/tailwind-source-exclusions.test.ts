import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, normalize, relative, resolve } from "node:path";
import { test } from "node:test";

// globals.css keeps design-system components that no route imports out of Tailwind's source scan
// (`@source not`), so their utilities do not ship in the shared stylesheet (ratchets/bundle.json css
// ceilings). This guard fails when an excluded file becomes reachable from a route, which would
// render it unstyled; remove its `@source not` line in the same change.
const root = resolve(import.meta.dirname, "../..");
const globals = readFileSync(join(root, "src/app/globals.css"), "utf8");
const excluded = [...globals.matchAll(/^@source not "\.\.\/([^"]+)";$/gm)].map(
  (m) => `src/${m[1]}`,
);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const files = new Set(
  [...walk(join(root, "src")), ...walk(join(root, "config"))]
    .filter((f) => /\.tsx?$/.test(f))
    .map((f) => relative(root, f)),
);
const aliases: [string, string][] = [
  ["@/", "src/"],
  ["@config/", "config/"],
];
const importPattern = /(?:from|import)\s*\(?\s*["']([^"']+)["']/g;

function resolveImport(from: string, spec: string): string | undefined {
  let base: string | undefined;
  if (spec.startsWith(".")) base = normalize(join(dirname(from), spec));
  else
    for (const [prefix, dir] of aliases)
      if (spec.startsWith(prefix)) base = dir + spec.slice(prefix.length);
  if (!base) return undefined;
  return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find((c) =>
    files.has(c),
  );
}

function reachableFromRoutes(): Set<string> {
  const entries = [...files].filter(
    (f) =>
      /^src\/app\/.*\/?(page|layout|error|global-error|not-found|route|sitemap|robots|opengraph-image|icon)\.tsx?$/.test(
        f,
      ) && !f.includes("page.design"),
  );
  const seen = new Set(entries);
  const stack = [...entries];
  for (let file = stack.pop(); file; file = stack.pop()) {
    for (const [, spec] of readFileSync(join(root, file), "utf8").matchAll(importPattern)) {
      const target = spec ? resolveImport(file, spec) : undefined;
      if (target && !seen.has(target)) {
        seen.add(target);
        stack.push(target);
      }
    }
  }
  return seen;
}

test("every Tailwind @source exclusion names an existing file", () => {
  assert.ok(excluded.length > 0);
  for (const file of excluded) assert.ok(existsSync(join(root, file)), `${file} does not exist`);
});

test("no file excluded from the Tailwind scan is reachable from a route", () => {
  const reachable = reachableFromRoutes();
  const live = excluded.filter((file) => reachable.has(file));
  assert.deepEqual(
    live,
    [],
    `reachable from a route, drop its @source not line: ${live.join(", ")}`,
  );
});
