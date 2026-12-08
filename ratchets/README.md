# Ratchets

One JSON file per metric (roadmap M1-9; `docs/master-plan/scorecard.md`). Every value has a `key`,
a number, a `unit` and a `direction`: `min` is a floor that may only rise, `max` is a ceiling that
may only fall. `measuredAt`, `commit` and `source` say where the baseline comes from.

- `tools/scorecard/ratchets.ts` loads and validates the files (`node tools/scorecard/ratchets.ts`).
- `tests/unit/ratchets.test.ts` fails when a file is invalid or when a baseline is loosened against
  the merge base with `origin/develop`. Tightening is a normal change; loosening needs an ADR. An owner-approved loosening is recorded
  in the file as `rebaseline` (`adr`, `approved`, `from`); it is honoured only for a new ADR added in
  the same change (ADR-0019), once per ADR.
- Optional `mode` (`warn` or `enforce`, absent means enforce), `expires` and `calibrated`: a `warn`
  ratchet is a time-boxed soft gate for gates that cannot be green yet. `expires` (YYYY-MM-DD) is
  the last day it only warns, at most 14 days after `measuredAt`; it enforces from 00:00 UTC the
  next day (`ratchetPhase`, which fails closed on a missing, malformed or too-distant `expires`).
  A ratchet with a `mode` must set `calibrated: true` (values taken from real CI runs, not
  placeholders) once it enforces, and a unit test fails otherwise. Postponing `expires`, going
  enforce to warn or withdrawing `calibrated` counts as loosening.
- Baselines today: `interaction` (frame time, LoAF and INP proxy; `mode` and `expires` are in the file, see docs/development.md), `mutation` (M2-3, scoped modules, no collector in the scorecard yet), `coverage`, `diff-coverage` (changed-line floor per PR, `tools/ci/diff-coverage.ts`), `bundle`, `lighthouse` (live, mobile), `lighthouse-lab` (production-config export, CI gate `tools/lhci-assert.ts`), `guard` (D1: violations of the architecture guards, collected by `tools/scorecard/guard.ts`, ceiling 0), `a11y`, `design-lint` (legacy counts of the design lint), `ci-duration` (wall-clock ceilings of `ci.yml` from the run history, refreshed by hand, no collector), `repo-size` and
  `complexity` (enforced by `tests/unit/complexity.test.ts`, M4-3). The plan adds more files as their gates land (`scorecard-axes`, ...); the nightly scorecard (M2-9) compares measurements with
  these baselines.

## Scorecard run (M2-9)

`npm run scorecard -- --inputs <dir> --out scorecard.json [--need coverage,bundle,repo-size]`
(`tools/scorecard/run.ts`) measures what the inputs contain, maps each measurement onto the ratchet
`key`, and exits 1 when a floor is undercut or a ceiling exceeded. Measurements are compared raw (not
rounded; the baselines are rounded values, so a run within rounding of a baseline can read as a
regression). Inputs: `coverage/lcov.info` (`coverage`), `bundle.json` from
`node tools/check-bundle-budget.ts --json` (`bundle`), `.lighthouseci/` (`lighthouse`, median over
all runs per URL and metric), repo size from `git ls-files` (`repo-size`) and the architecture guard violations counted from the source tree (`guard`, the D1 input). `a11y` and `complexity`
have no collector yet. Anything not measured is `missing` (never pass); an absent or malformed input
is recorded with a reason under `inputProblems`. `--need` makes missing values of the listed
metrics fail the run. `scorecard.json` lists per metric the baseline, the measurement and the status,
and per axis (D*, P*, C*) which metrics feed it (an axis with an absent or empty input group is
`missing`); judgement axes are `evaluator` and are not computed.

The nightly `scorecard` job produces coverage, bundle and repo size itself and requires all three; it is a
prerequisite of `Nightly required checks` (`tools/ci/acceptance.ts`), so a regression or an incomplete
required input turns the nightly red. It binds only what the nightly collects (`guard` is measured in the same run): `lighthouse` (live-site
baselines against the local lab export, not comparable), `a11y`, `complexity`, `design-lint`,
`interaction`, `lighthouse-lab`, `mutation` and `diff-coverage` stay `missing` by design because the
nightly has no receipt for them (they run in PR CI or the weekly run, each with its own gate).
Regressions are reported, not hidden, and the baselines are not loosened. State when this was written
(2026-12-05): `repo-size` was brought back under its ceiling in M6-1 (#262, ceiling 45125000 bytes);
the `bundle` ceilings are blocked on an owner decision recorded in `docs/master-plan/progress.md`.

`lighthouse-lab` starts from the medians of CI run 43592256267 (first-party `js-kb` gated, `third-party-js-kb`
reported at WARN only, revisit in M3-3). To tighten it later, download the `lighthouse` artifact and run
`node tools/lhci-assert.ts ratchets/lighthouse-lab.json --suggest --dir=<artifact dir>` (10% headroom,
never looser than the current values), review the output and commit it over the file.
