import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { cleanEnv, runCli } from "./cli-process.ts";

const tool = new URL("../../tools/check-assistant-disabled.ts", import.meta.url).pathname;

function put(root: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
}
const info = (assistant: string) => JSON.stringify({ output: "standalone", assistant });

function withRoot(body: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), "pv-assistant-disabled-"));
  try {
    body(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const run = (root: string, ...args: string[]) =>
  runCli(tool, args, root, { ...cleanEnv(), NEXT_PUBLIC_ASSISTANT_API_ORIGIN: "" });

test("an assembled site (public/build-info.json) without assistant code passes", () => {
  withRoot((root) => {
    put(root, {
      "site/public/build-info.json": info("disabled"),
      "site/.next/server/app/index.html": "<main>Pequeverso</main>",
    });
    const result = run(root, "site");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /carry no assistant code/);
  });
});

test("an export-style directory (build-info.json at its root) is still understood", () => {
  withRoot((root) => {
    put(root, { "dir/build-info.json": info("disabled"), "dir/index.html": "<main>ok</main>" });
    assert.equal(run(root, "dir").status, 0);
  });
});

test("a marker in an emitted file fails the check", () => {
  withRoot((root) => {
    put(root, {
      "site/public/build-info.json": info("disabled"),
      "site/.next/static/chunks/a.js": 'fetch("/api/v1/session")',
    });
    const result = run(root, "site");
    assert.equal(result.status, 1);
    assert.match(result.stderr, /contains an assistant marker/);
  });
});

test("a build that does not record assistant disabled, or has no build info, fails", () => {
  withRoot((root) => {
    put(root, { "site/public/build-info.json": info("enabled"), "site/index.html": "x" });
    const enabled = run(root, "site");
    assert.equal(enabled.status, 1);
    assert.match(enabled.stderr, /does not record assistant: "disabled"/);
    put(root, { "bare/index.html": "x" });
    const missing = run(root, "bare");
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /build-info\.json is missing or unreadable/);
  });
});

test("--allow-enabled accepts an explicitly enabled verification build with a warning", () => {
  withRoot((root) => {
    put(root, { "site/public/build-info.json": info("enabled"), "site/index.html": "x" });
    const result = run(root, "--allow-enabled", "site");
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stderr, /assistant ENABLED build/);
  });
});
