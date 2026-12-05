import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";

const root = new URL("../../", import.meta.url).pathname;

/**
 * Living documentation only: the plan (`docs/master-plan`, except its index), ADRs (their paths are
 * checked by adr-index.test.ts, with `Path note`) and dated verification records describe past or
 * target states by design.
 */
const SKIPPED = ["docs/verification/", "docs/master-plan/", "docs/decisions/"];
const INCLUDED_EXCEPTIONS = ["docs/master-plan/README.md", "docs/decisions/README.md"];
/** Backticked paths that exist only after a build. */
const GENERATED = new Set(["public/build-info.json", "src/shared/styles/cn-tables"]);
const TOP_DIRS = [
  "src/",
  "config/",
  "content/",
  "docs/",
  "tools/",
  "tests/",
  ".github/",
  "ratchets/",
  "public/",
  ".agents/",
  ".claude/",
  "contracts/",
  "design/",
];

function markdownFiles(dir: string): string[] {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return markdownFiles(rel);
    return entry.name.endsWith(".md") ? [rel] : [];
  });
}

const files = [
  "README.md",
  "AGENTS.md",
  "CLAUDE.md",
  "CONTRIBUTING.md",
  ...markdownFiles("docs").filter(
    (file) =>
      INCLUDED_EXCEPTIONS.includes(file) || !SKIPPED.some((prefix) => file.startsWith(prefix)),
  ),
];

/** Lines outside fenced code blocks. */
function proseLines(markdown: string): string[] {
  let fenced = false;
  return markdown.split("\n").filter((line) => {
    if (line.startsWith("```")) fenced = !fenced;
    return !fenced && !line.startsWith("```");
  });
}

/** Relative markdown link targets on a line that do not exist. */
function staleLinks(file: string, line: string): string[] {
  const targets = [...line.matchAll(/\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? "");
  return targets
    .filter((target) => !/^(https?:|mailto:|#)/.test(target))
    .filter((target) => {
      const relative = decodeURIComponent(target.split("#")[0] ?? "");
      return !existsSync(path.join(root, path.dirname(file), relative));
    })
    .map((target) => `${file}: link ${target}`);
}

/** Backticked repository paths on a line that do not exist. */
function stalePaths(file: string, line: string): string[] {
  const paths = [...line.matchAll(/`([\w./@-]+)`/g)].map((match) =>
    (match[1] ?? "").replace(/[.,:;]$/, ""),
  );
  return paths
    .filter((target) => TOP_DIRS.some((dir) => target.startsWith(dir)) && !GENERATED.has(target))
    .filter((target) => !existsSync(path.join(root, target)))
    .map((target) => `${file}: path ${target}`);
}

test("relative markdown links and backticked repository paths resolve", () => {
  const stale = files.flatMap((file) =>
    proseLines(readFileSync(path.join(root, file), "utf8")).flatMap((line) => [
      ...staleLinks(file, line),
      ...stalePaths(file, line),
    ]),
  );
  assert.deepEqual(stale, []);
});
