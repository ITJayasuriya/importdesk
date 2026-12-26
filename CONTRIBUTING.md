# Contributing

Start with the [product scope](docs/IMPLEMENTATION.md),
[ownership boundaries](docs/architecture.md) and [current status](docs/STATUS.md).
Open an issue describing the user problem before a major change. Fork and use a
short-lived branch; pull requests must pass the repository's required quality check.
Maintainer acknowledgment target is seven days, not a support SLA.

## Reproduce locally

Use Node 24.21.0 (`.nvmrc`) and the committed npm lockfile. No account, cloud service,
environment secret or real user CSV is needed.

```sh
npm ci
npx playwright install chromium webkit
npm run check
npm test
npm run build
npm run test:e2e:local
npm run test:production -- --project=chromium --project=webkit
```

On Linux install all three browsers with `npx playwright install --with-deps chromium firefox webkit`,
then run `npm run test:e2e` and `npm run test:production`. Local Firefox on this Mac
has a documented startup issue; omitting it locally is not evidence of Firefox
compatibility. Production tests require a fresh build and emulate the built Pages
headers on Vite preview; Cloudflare enforcement needs a separate deployed check.
The dev/browser suite uses port4171 and production preview uses43171. Stop your
own earlier server if the test reports a collision; do not reuse another app's server.

`npm run dev` opens the workbench locally. Complete the README inventory walkthrough
with its synthetic sample, download a recipe, reimport the same sample and replay
it before changing the workflow. Check accepted+rejected totals and exact leading
zeroes/date interpretation. Use the fictional parts fixtures for custom schema work.
See [testing.md](docs/testing.md) and [performance evidence](docs/PERFORMANCE.md)
for specialized commands, measured limits and unverified combinations.

## A first ten-minute task

Add one small synthetic UTF-8 CSV edge case to the parser fixture/tests:
`src/domain/csv.test.ts` and `fixtures/`. State the delimiter/header choices, exact
expected cell strings and physical source lines. Preserve original whitespace,
duplicate headers and leading zeroes; no guessed coercion. Run `npm test -- src/domain/csv.test.ts`.
Keep the reproduction small and include provenance stating that the values are
fictional. Propose a distinct missing case rather than copying an existing test.

## Change the canonical owner

Domain logic belongs in `src/domain/`; worker commands and identity checks in
`src/worker/`; explicit storage/recovery in `src/storage/`; native forms and bounded
inspectors in `src/features/`. React must not hold a second complete row store or
reimplement validation. Recipes/schemas are closed versioned data: a new operation
needs deterministic tests and export/replay implications. Storage changes need a
corruption/migration/rollback contract; never silently delete an unsupported record.

Add meaningful regressions for behavior changes and desktop/mobile screenshots for
UI changes. Preserve keyboard/focus/error/offline behavior and all-engine CI. Do not
weaken a check, add privileged fork execution or include production secrets to get a
PR green. Timing evidence must name hardware, revision, raw samples and limitations;
the100k cap is a rejection bound, not unlimited-scale support.

Use fictional data for issues, traces and screenshots. Do not upload customer files,
credentials or saved-session payloads to AI services or public artifacts. Follow
[SECURITY.md](SECURITY.md) for private vulnerability reporting. AI-assisted work is
welcome when its contributor understands it, verifies it and preserves provenance;
do not misrepresent generated work as an independent human review.
