# Run the checks

Run only what your change touches while you work, and let CI run the full matrix.

| Change | Run |
|---|---|
| Any code | `npm run lint`, `npm run typecheck`, `npm test` |
| Unused exports or files | `npm run knip:production` |
| Pages, copy, build config | `npm run build:site` (builds the standalone server and assembles `site/`), then `npm run check:rendered` and `npm run check:bundle` |
| Media | `npm run check:media` |
| Product registry | `node tools/gen-commerce-reference.ts`, then `npm test` |
| Everything, as CI's first gate | `npm run check` |

Browser tests (`npm run test:browser`), Lighthouse (`npm run lhci`) and the mutation run are heavy:
CI runs them on every pull request; run one locally only when you are working on that area, one
at a time. The numbers they must meet live in `ratchets/*.json` and only tighten; see
[Development](../development.md) for every command and
[the CI profile](../reference/ci-profile.md) for what each job covers.

Before opening a pull request, `node tools/ci/diff-coverage.ts --base origin/develop` after
`npm run test:coverage` reports the share of your changed lines the unit tests run (floor in
`ratchets/diff-coverage.json`).
