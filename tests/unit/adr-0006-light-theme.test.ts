import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

// ADR-0006 decision 3 (light theme only) and its evidence section stay true to the source.
const root = new URL("../../", import.meta.url).pathname;

function sources(dir: string): string[] {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.(css|ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

const DARK_THEME = [
  ["prefers-color-scheme rule", /prefers-color-scheme/],
  [".dark selector", /\.dark\b/],
  ["@custom-variant dark", /@custom-variant\s+dark/],
  ["dark: utility", /(?<![\w-])dark:[\w[!-]/],
] as const;

test("ADR-0006 carries the light-theme evidence section", () => {
  const adr = readFileSync(
    join(root, "docs/decisions/ADR-0006-shadcn-tailwind-design-system.md"),
    "utf8",
  );
  assert.match(adr, /^## Evidence: single light theme$/m);
  assert.match(adr, /Not measured: the repository holds no user research/);
});

test("the token sheet pins color-scheme: light", () => {
  assert.match(
    readFileSync(join(root, "src/shared/tokens/theme.css"), "utf8"),
    /color-scheme: light;/,
  );
});

test("no source defines or uses a dark theme", () => {
  const found = sources("src").flatMap((file) => {
    const text = readFileSync(join(root, file), "utf8");
    return DARK_THEME.filter(([, pattern]) => pattern.test(text)).map(
      ([name]) => `${file}: ${name}`,
    );
  });
  assert.deepEqual(found, []);
});

test("the dark-theme patterns do match what they describe", () => {
  const samples = [
    "@media (prefers-color-scheme: dark) {}",
    ".dark .card {}",
    "@custom-variant dark (&:is(.dark *));",
    'className="bg-white dark:bg-black"',
  ];
  for (const sample of samples)
    assert.ok(
      DARK_THEME.some(([, pattern]) => pattern.test(sample)),
      sample,
    );
  assert.equal(
    DARK_THEME.some(([, pattern]) => pattern.test('const variants = { dark: "x" };')),
    false,
  );
});
