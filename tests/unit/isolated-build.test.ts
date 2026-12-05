import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { isolatedBuild } from "../../tools/lib/isolated-build.ts";
import { cleanEnv } from "./cli-process.ts";

const repoFile = (path: string) => new URL(`../../${path}`, import.meta.url).pathname;

// A fake `next build` that writes what tools/ci/assemble-site.ts expects of a standalone build and
// records the environment it was given.
const fakeBuild = `
const { mkdirSync, writeFileSync } = require("node:fs");
mkdirSync(".next/standalone/.next", { recursive: true });
mkdirSync(".next/static/chunks", { recursive: true });
mkdirSync("public", { recursive: true });
writeFileSync(".next/standalone/server.js", "// server");
writeFileSync(".next/standalone/package.json", "{}");
writeFileSync(".next/standalone/.next/BUILD_ID", "fake");
writeFileSync(".next/static/chunks/a.js", "// chunk");
writeFileSync("public/build-info.json", JSON.stringify({ output: "standalone" }));
writeFileSync("public/seen-env.json", JSON.stringify({
  output: process.env.NEXT_OUTPUT,
  extra: process.env.EXTRA,
  leaked: process.env.PV_TEST_LEAK ?? null,
}));
`;

function fakeRepo(): string {
  const root = mkdtempSync(join(tmpdir(), "pv-isolated-build-test-"));
  mkdirSync(join(root, "node_modules"));
  mkdirSync(join(root, "tools/ci"), { recursive: true });
  copyFileSync(repoFile("tools/ci/assemble-site.ts"), join(root, "tools/ci/assemble-site.ts"));
  writeFileSync(join(root, "build.cjs"), fakeBuild);
  writeFileSync(
    join(root, "package.json"),
    JSON.stringify({ name: "fake", type: "module", scripts: { build: "node build.cjs" } }),
  );
  writeFileSync(join(root, ".env.local"), "SECRET=never-copied\n");
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], {
      cwd: root,
      stdio: "ignore",
      env: {
        ...cleanEnv(),
        HOME: root,
        GIT_CEILING_DIRECTORIES: dirname(root),
      },
    });
  git("init", "-q");
  git("add", "package.json", "build.cjs", "tools");
  git("commit", "-q", "-m", "fake");
  return root;
}

test("isolatedBuild builds a copy with an explicit environment and hands over the assembled site", () => {
  const root = fakeRepo();
  process.env.PV_TEST_LEAK = "from-the-callers-shell";
  try {
    let seen: Record<string, unknown> | undefined;
    isolatedBuild(root, { EXTRA: "yes" }, (site) => {
      assert.ok(existsSync(join(site, "server.js")));
      assert.ok(existsSync(join(site, ".next/static/chunks/a.js")));
      assert.equal(existsSync(join(site, "node_modules")), false);
      seen = JSON.parse(readFileSync(join(site, "public/seen-env.json"), "utf8"));
    });
    assert.deepEqual(seen, { output: "standalone", extra: "yes", leaked: null });
    // The repository itself is never built into or assembled.
    assert.equal(existsSync(join(root, ".next")), false);
    assert.equal(existsSync(join(root, "site")), false);
  } finally {
    delete process.env.PV_TEST_LEAK;
    rmSync(root, { recursive: true, force: true });
  }
});

test("isolatedBuild never copies .env files into the build", () => {
  const root = fakeRepo();
  try {
    isolatedBuild(root, {}, (site) => {
      assert.equal(existsSync(join(site, "..", ".env.local")), false);
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("isolatedBuild removes its temporary copy and surfaces a build failure", () => {
  const root = fakeRepo();
  writeFileSync(join(root, "build.cjs"), "process.exit(3)");
  try {
    assert.throws(() => isolatedBuild(root, {}, () => assert.fail("callback must not run")));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
