import assert from "node:assert/strict";
import path from "node:path";
import { test } from "node:test";
import { guardMeasurements, guardViolations } from "../../tools/scorecard/guard.ts";
import { loadRatchets } from "../../tools/scorecard/ratchets.ts";
import { axisReports, compare } from "../../tools/scorecard/scorecard.ts";
import { sourceModule } from "../helpers/source-architecture.ts";

const ratchets = loadRatchets(path.resolve(import.meta.dirname, "../../ratchets"));
const guard = ratchets.find((ratchet) => ratchet.metric === "guard");

test("the committed guard receipt is a zero ceiling on violations", () => {
  assert.deepEqual(
    guard?.values.map(({ key, value, direction }) => [key, value, direction]),
    [["violations", 0, "max"]],
  );
});

test("the working tree has no guard violations and feeds the D1 axis", () => {
  const measured = guardMeasurements();
  assert.deepEqual(measured, { violations: 0 });
  const report = compare(ratchets, { guard: measured });
  assert.equal(report.guard?.[0]?.status, "pass");
  assert.equal(axisReports(report).D1?.status, "pass");
});

test("a misplaced module, a server import from the client and a cycle each count as a violation", () => {
  const clean = new Map([["src/shell/a.ts", sourceModule("a.ts", "export const a = 1;")]]);
  assert.deepEqual(guardViolations(clean, clean), []);
  const placement = new Map([["src/unclassified/x.ts", sourceModule("x.ts", "export {};")]]);
  assert.deepEqual(guardViolations(new Map(), placement), ["src/unclassified/x.ts"]);
  const cyclic = new Map([
    ["src/shell/a.ts", sourceModule("a.ts", 'import "./b.ts";')],
    ["src/shell/b.ts", sourceModule("b.ts", 'import "./a.ts";')],
  ]);
  assert.equal(
    guardViolations(new Map(), cyclic).filter((v) => v.startsWith("runtime cycle")).length,
    1,
  );
  const unresolved = new Map([
    ["tools/start.ts", sourceModule("start.ts", 'import { r } from "@server/missing.ts";')],
  ]);
  assert.equal(guardViolations(unresolved, new Map()).length, 1);
});
