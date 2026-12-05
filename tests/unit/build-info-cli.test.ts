import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cleanEnv, runCli } from "./cli-process.ts";

const script = new URL("../../tools/build-info.ts", import.meta.url).pathname;

test("build-info records the revision, the standalone output and the flags in public/build-info.json", () => {
  // The tool resolves the repository root from its own location: run a copy inside a scratch tree.
  const root = mkdtempSync(join(tmpdir(), "pv-build-info-"));
  try {
    mkdirSync(join(root, "tools"));
    copyFileSync(script, join(root, "tools/build-info.ts"));
    const result = runCli(join(root, "tools/build-info.ts"), [], root, {
      ...cleanEnv(),
      GITHUB_SHA: "0123456789abcdef0123",
      GITHUB_REF_NAME: "develop",
      NEXT_PUBLIC_ASSISTANT_ENABLED: "true",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.equal(
      result.stdout,
      "build-info: 0123456789ab (develop, standalone, assistant enabled)\n",
    );
    const info = JSON.parse(readFileSync(join(root, "public/build-info.json"), "utf8"));
    assert.equal(info.sha, "0123456789abcdef0123");
    assert.equal(info.output, "standalone");
    assert.equal(info.assistant, "enabled");
    assert.equal(info.site_analytics, "disabled");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
