# ADR-0015: Mutation testing with StrykerJS on node:test (E7 spike outcome)

Date: 2026-11-14 · Status: accepted (M2-3)

## Context

`docs/master-plan/testing.md` section 3 kept unit tests on `node:test` and asked for a spike: can
StrykerJS run on `node:test` through `tap-runner` with TypeScript 7, within an incremental PR budget
of 5 minutes and a weekly full budget of 30 minutes? The fallback was to move the scoped modules'
tests to Vitest.

## Decision

1. StrykerJS 10.1.1 with `@stryker-mutator/tap-runner` (dev dependencies only; the added licences are
   MIT, Apache-2.0, ISC, BlueOak-1.0.0 and BSD-3-Clause, all on the dependency-review allow-list;
   no LGPL). `node:test` stays; no Vitest.
2. No checker plugin. The TypeScript checker needs the JS compiler API, absent from TypeScript 7
   (`ts.parseConfigFileTextToJson` is not a function); mutants that do not compile show up as runtime
   errors and are excluded from the score. Revisit when TypeScript 7.1 ships the API.
3. Sandbox mode works only if the sandbox holds no tsconfig: Stryker's preprocessor calls the same
   missing API, so `stryker.config.json` ignores `tsconfig*.json` (type stripping needs neither). It
   also ignores `.claude`, `.agents`, `.codex` (symlinked directories break the file copy). Do not use
   `inPlace`: it rewrites every source file and leaves them mutated when the run is killed.
4. Scope (`mutate` in `stryker.config.json`): pure domain modules only, never UI glue: product
   schema, checkout URL, consent, playground domain, edge rules, assistant domain and application.
   Tests are the unit suites that cover them, with fast-check at `FC_NUM_RUNS=25`, seed 20261114.
   The consent domain and SEO view modules named in the plan do not exist yet and join when they land.
5. Thresholds: high 80, low 65, break 60 for the weekly full run, which targets 75-80. Baselines are
   in `ratchets/mutation.json`: the global `score` (68.58 at the spike, 89.79 after M6-2) and a per-file floor in `files`; both may
   only rise.
6. CI. PR: job `mutation` in `ci.yml`, selected by the `mutation` profile of `.github/ci-profile.json`
   (scoped modules or the mutation tooling changed), 5 minute job timeout and 4 minute Stryker step.
   `tools/ci/mutation-scope.ts` turns the PR diff (`HEAD^1`, the merge ref) into `--mutate`: more than
   8 scoped files are left to the weekly run, a tooling-only change smoke-runs the smallest scoped file,
   and release PRs (`develop` to `main`) and non-PR events skip. Stryker runs with `break` 0 and
   `tools/ci/mutation-gate.ts` fails only when a mutated file scores below its recorded per-file
   baseline; a file with no baseline must reach 60. The job restores the incremental file saved by the
   weekly run; a cache miss is only slower. Weekly: `mutation-weekly.yml` (Monday 03:41 UTC, 30 minute
   timeout) runs the full scope, fails when the global score is below `ratchets/mutation.json`
   (nothing is updated automatically), saves the incremental file and uploads the JSON report.

## Measurements

Workstation under heavy load (load average 35-70 on a shared WSL machine, 2 Stryker workers, the
Stryker process got about 33 percent of one CPU): the full run took 47 min 18 s for 1565 mutants,
about 16 CPU-minutes (user 684 s, system 281 s). The initial dry run took 52-117 s there
(14-29 s net test time). An incremental run of two files against a full incremental file took
1 min 43 s wall. On a quiet 2-vCPU runner the full run should land well under the 30 minute budget,
but this is not measured; the first weekly run is the real check, and the timeouts fail loudly.

Score 68.58 (997 killed, 5 timed out, 362 survived, 97 without coverage; 104 runtime errors excluded):
`checkout-url.ts` 98.4, `syllable-game.ts` 80.3, `links.ts` 80.0, `visitor-context.ts` 77.4,
`conversation.ts` 76.7, `rich-text.ts` 71.0, `consent.ts` 70.1, `edge-rules.ts` 66.9,
`assistant.ts` 60.3, `ports.ts` 33.3, `config/products/schema.ts` 29.8, `models.ts` 0.0 (types and
constants only). The first jobs to raise the score are the product schema and assistant `models.ts`/`ports.ts` tests.

## Consequences

- Good: no test migration, one runner, mutation evidence in CI without new infrastructure.
- Bad: no type-aware mutant filtering until TypeScript 7.1 (noisier survivors); the per-file floors
  start low (the product schema 29.76, assistant `models.ts` 0) and rise only when someone raises
  them; mutation runs are the slowest unit-level job and use two workers.
- Risk: the 5 minute PR and 30 minute weekly budgets are unverified on CI hardware. If exceeded,
  lower `concurrency`-bound work by narrowing `mutate`, or move the scoped tests to Vitest.

M6-2 (2026-12-05): tests only, no scope change. Full run 89.79 (1342 killed, 13 timed out, 146 survived,
8 without coverage; 123 runtime errors excluded), up from 73.76 on the current develop. New suites:
`products-schema` (field-level and registry rules of `config/products/schema.ts`, 27.4 to 91.7),
`assistant/assistant-controller` (`assistant.ts` 60.3 to 88.4), `assistant/conversation-reducer`
(`conversation.ts` 76.7 to 98.2), `edge-rules-logic` (66.9 to 98.7 with the survivors of the prior run)
and `assistant/models-and-ports` (`ERROR_CODES` against the contract examples, `AssistantError`; both
files 100). `ports.ts` and `models.ts` stay in `mutate`: they hold real runtime code (a class and the
error-code table), so they are not type-only. No Stryker disable comment was added. Remaining
survivors are mainly `rich-text.ts`, `links.ts`, `browser-storage.ts` and `policy.ts`, each at or above
70 and ratcheted at their measured floors. Break 60 is enforced: `stryker.config.json` `thresholds.break`
for the weekly `npm run test:mutation` (plus `mutation-gate.ts --global`), and the PR gate fails a
changed scoped file below its floor, or below 60 when it has none.

M6-2 margin (2026-12-07): the weekly run had left every per-file floor within 0.30 points of its
measured score, so a CI run slightly lower tripped the PR gate on unrelated pull requests. Tests only:
edge suites for `rich-text.ts`, `links.ts`, `consent/domain/policy.ts`, `syllable-game.ts`,
`assistant.ts` and `config/products/schema.ts` took them to 98.92, 98.46, 96.02, 97.37, 96.23 and
100 (scoped runs, `FC_SEED=20261114 FC_NUM_RUNS=25`), and each floor is now that score minus 0.5.
The global floor 96.91 is derived from the CI full run with those six files replaced by their scoped
results, not measured end to end. Survivors left on purpose:

- Equivalent (cannot change behavior): `links.ts` `index <= value.length` (`charCodeAt` past the end
  is NaN) and the empty `catch` of `parse` (callers treat undefined and null alike); `rich-text.ts`
  `match[1] ?? ""` (a bold match always has the group); `policy.ts` `\d+` to `\d` (the version is one
  digit, both give null), `(header || "")` (the replacement has no `=`), `at >= 0` (`=` at position 0
  never matches the key), `only !== undefined` (guaranteed by the length check), `typeof value !==
  "object"` in `parseConsentState` and `explicitGrant` and `typeof state.updatedAt` (primitives fall
  through to the same null or false); `syllable-game.ts` `count < 2` and `index >= 0` (a one-tile
  shuffle and the last swap are unobservable).
- Dead or redundant in `assistant.ts`: `sentInput ?? {...}` (always set), `if (current.stopping)` after
  `started` (stop aborts first, the guard above returns), `if (!current.runId)` in `requestCancel`
  (callers check), `!current.settled` in the abort branch (settled and aborted cannot coincide),
  `state.session === "opening"` in `reconnect` (`open` already shares the request). The stale
  generation checks at the `run` catch and the end-of-stream check are also covered by the reducer's
  turn-key filter, so a mutant there needs a key collision that unique ids prevent.
