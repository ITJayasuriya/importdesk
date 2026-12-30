# ImportDesk

[![CI](https://github.com/ITJayasuriya/importdesk/actions/workflows/ci.yml/badge.svg)](https://github.com/ITJayasuriya/importdesk/actions/workflows/ci.yml)

A browser-only CSV validation and repair workbench. The inventory alpha imports UTF-8 CSV in a worker, preserves originals, confirms positional mapping, checks required/date/integer/unique-ID rules, previews repairs and exports accepted/rejected CSV with explicit spreadsheet-safety choices. Duplicate review, versioned recipe download/replay and undo/redo are implemented. This branch also supports custom schema JSON loading/download, explicit mapping confirmation and paginated inspection; see the [synthetic parts walkthrough](docs/destination-schema.md). Custom recipe replacement/history and validated exports are implemented on this branch, along with [opt-in saved sessions and recovery](docs/saved-sessions.md). Custom scalar authoring and paginated duplicate review are implemented locally; [release gates](docs/STATUS.md) remain open, so this is not full v1.

## Try the inventory preview

1. Choose **Try inventory sample** (synthetic data) or select a local UTF-8 CSV.
2. Select comma, semicolon or tab and whether the first row is a header. Confirm both settings, then choose **Import source preview**. If a source is already open, separately confirm replacing its mapping, repairs and undo/redo history. Back up or save first; the saved copy stays unchanged.
3. Inspect raw values and source line numbers. Leading zeroes, whitespace, quoted newlines, duplicate IDs and ambiguous dates stay unchanged. Use Previous/Next page for longer files.
4. Inspect the six destination mappings, confirm them, then choose **Check inventory values**. The sample reports four rows needing attention: two sharing an Asset ID, one ambiguous date and one empty label. Export revalidates the chosen revision and separately checks spreadsheet safety. See [mapping contract](docs/inventory-mapping.md).
5. Preview and apply a missing Label replacement such as `Spare stool`. Inspect the exact before/after value first. Applied repairs update inventory rule counts while originals stay unchanged; see the [repair walkthrough and contract](docs/missing-value-repair.md).
   Browse all issues beyond the summary sample using the [issue navigation guide](docs/issue-navigation.md), with destination/reason filters and original/current values.

6. Choose **Convert inspection dates**, explicitly select the source format and preview the before/after values. Day-first `01/02/2026` becomes `2026-02-01`; month-first becomes `2026-01-02`. Invalid dates remain issues. Applying both the sample label fill and date conversion leaves two duplicate-ID rows unresolved.
7. Review duplicate rows and preview retaining one member per exact-ID group before applying. The supplied sample can retain source line 2 and exclude line 6. Originals stay visible; see the [duplicate walkthrough](docs/duplicate-review.md).
8. Review export counts and safety changes, then explicitly download accepted CSV and the rejected report. Complete export is blocked while issues remain; partial export requires consent. See the [export walkthrough](docs/export-review.md).
9. An import error accepts no partial source; correct the input/settings and retry. Cancel stops the active import. Refresh discards unsaved changes; use the explicit [device save and backup controls](docs/saved-sessions.md) to retain a copy. To trim a field, choose **Trim surrounding whitespace**, select the destination field and choose **Preview trimming** before applying. Inspect new duplicates and use **Undo last step** if needed.

File content stays in the browser. No accounts, upload endpoint, analytics or automatic persistence. Current rejection limits: 20 MiB, 100,000 data rows, 50 columns and 64 KiB UTF-8 per cell. The [100k-row UI repair/replay and combined 100-step session samples](docs/PERFORMANCE.md#final-frozen-source-measurement--29-december) check exact exports, history and cancellation in both local engines. Sampled aggregate browser RSS reached about 1.84 GiB in Chromium and 2.08 GiB in isolated WebKit, including its reparented helpers. Shared pages/test allocations are included; these are sampled lab observations, not exact peaks or a low-memory-device guarantee. Smaller-device suitability remains unverified.

Keyboard users can use the workbench section links to reach source, mapping, issues, repairs, history and export; each link focuses its heading. “Back to workbench sections” returns from the footer. On macOS Safari/WebKit, Option+Tab includes every control and link. Source and duplicate pages focus their updated heading. See [accessibility evidence and remaining checks](docs/accessibility.md).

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

Targeted corrections: [edit one mapped cell](docs/manual-cell-edits.md) with preview, undo and source-bound recipe replay.

For a bug report, [prepare and inspect local diagnostics](docs/diagnostics.md): versions, bounds, capability flags and processing error codes, without file contents or error messages.

Custom destinations: [load a schema, confirm its mappings and activate its rules](docs/destination-schema.md#activate-the-mapped-rules-and-repair-the-parts-fixture) through a preview, without writing recipe JSON. Existing work is replaced only after explicit consent. Custom recipe replay, interactive [scalar authoring](docs/custom-step-authoring.md) and [duplicate review](docs/duplicate-review.md#custom-destinations) reuse canonical previews and history.
