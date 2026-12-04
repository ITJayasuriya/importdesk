# ImportDesk

[![CI](https://github.com/ITJayasuriya/importdesk/actions/workflows/ci.yml/badge.svg)](https://github.com/ITJayasuriya/importdesk/actions/workflows/ci.yml)

A browser-only CSV inspection and repair workbench in development. The first implemented slice imports UTF-8 CSV into a worker and previews original values in 50-row pages. Explicit inventory mapping, required/date/integer/unique-ID checks and previewed missing-value and explicit date repairs are available. Explicitly confirmed accepted/rejected CSV exports with reviewed safety choices are implemented on the current branch. Bounded duplicate review and explicit retained-row choices are also implemented locally; excluded originals remain in the rejected report. Versioned recipe download/import with explicit replacement previews is available on this branch (see [recipe walkthrough](docs/recipes.md)). Ordered recipe undo/redo and explicit redo-discard consent are implemented locally. Configurable schemas and opt-in saved sessions are still being built; this is not yet the complete repair alpha.

## Try the inventory preview

1. Choose **Try inventory sample** (synthetic data) or select a local UTF-8 CSV.
2. Select comma, semicolon or tab and whether the first row is a header. Confirm both settings, then choose **Import source preview**.
3. Inspect raw values and source line numbers. Leading zeroes, whitespace, quoted newlines, duplicate IDs and ambiguous dates stay unchanged. Use Previous/Next page for longer files.
4. Inspect the six destination mappings, confirm them, then choose **Check inventory values**. The sample reports four rows needing attention: two sharing an Asset ID, one ambiguous date and one empty label. Export safety still needs validation; this is not a clean-export count. See [mapping contract](docs/inventory-mapping.md).
5. Preview and apply a missing Label replacement such as `Spare stool`. Inspect the exact before/after value first. Applied repairs update inventory rule counts while originals stay unchanged; see the [repair walkthrough and contract](docs/missing-value-repair.md).
6. Choose **Convert inspection dates**, explicitly select the source format and preview the before/after values. Day-first `01/02/2026` becomes `2026-02-01`; month-first becomes `2026-01-02`. Invalid dates remain issues. Applying both the sample label fill and date conversion leaves two duplicate-ID rows unresolved.
7. Review duplicate rows and preview retaining one member per exact-ID group before applying. The supplied sample can retain source line 2 and exclude line 6. Originals stay visible; see the [duplicate walkthrough](docs/duplicate-review.md).
8. Review export counts and safety changes, then explicitly download accepted CSV and the rejected report. Complete export is blocked while issues remain; partial export requires consent. See the [export walkthrough](docs/export-review.md).
9. An import error accepts no partial source; correct the input/settings and retry. Cancel stops the active import. Refresh discards the memory-only session.

File content stays in the browser. No accounts, upload endpoint, analytics or automatic persistence. Current rejection limits: 20 MiB, 100,000 data rows, 50 columns and 64 KiB UTF-8 per cell. The 100k parser boundary is unit-tested; browser performance at 100k×20 has not yet been measured.

The [inventory acceptance contract](docs/research/2026-11-25-workflow.md) explains the deliberate exceptions and the eventual repair/replay journey. No pilot observations or success metrics are claimed.

## Local development

Use Node 24.21.0.

```sh
npm ci
npm run dev
npm run check
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e:local # Chromium and WebKit on this Mac; CI runs all three browsers
```

Read [implementation plan](docs/IMPLEMENTATION.md), [engineering standards](docs/ENGINEERING.md) and [current status](docs/STATUS.md).

## Contributions

See [CONTRIBUTING.md](CONTRIBUTING.md). Report defects with synthetic data only.

[Live development demo](https://isuru-importdesk.pages.dev) · [Delivery board](https://github.com/users/ITJayasuriya/projects/2) · [Setup results](docs/SETUP-RESULT.md)
