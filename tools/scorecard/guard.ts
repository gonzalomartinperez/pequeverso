// D1 guard collector (docs/master-plan/scorecard.md, ratchets/guard.json): counts the violations
// that tests/unit/architecture.test.ts asserts to be empty, so the scorecard can read them as one
// number. Pure over a module map; `guardMeasurements` reads the working tree like the test does.
import {
  clientBoundaryViolations,
  firstRuntimeCycle,
  ownedImportViolations,
  runtimeGraph,
  type SourceModule,
  sourceFiles,
  sourceModule,
  sourcePlacementViolations,
} from "../../tests/helpers/source-architecture.ts";

/** Every violation of the import, placement, cycle and client/server boundary guards. */
export function guardViolations(
  owned: ReadonlyMap<string, SourceModule>,
  site: ReadonlyMap<string, SourceModule>,
): string[] {
  const cycle = firstRuntimeCycle(runtimeGraph(site));
  return [
    ...ownedImportViolations(owned),
    ...sourcePlacementViolations(site),
    ...(cycle ? [`runtime cycle: ${cycle.join(" -> ")}`] : []),
    ...clientBoundaryViolations(site),
  ];
}

const load = (directories: readonly string[]): Map<string, SourceModule> =>
  new Map(
    directories.flatMap((directory) =>
      sourceFiles(directory).map((file) => [file, sourceModule(file)] as const),
    ),
  );

/** The `guard` ratchet measurements for the working tree (same module sets as the architecture test). */
export function guardMeasurements(): Record<string, number> {
  const violations = guardViolations(
    load(["src", "content", "config", "tools", "tests"]),
    load(["src", "content", "config"]),
  );
  return { violations: violations.length };
}
