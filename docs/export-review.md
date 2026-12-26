# Review and download an inventory export

This workflow is implemented on the local implementation branch. Check the footer revision against docs/STATUS.md before expecting it on the live demo. Files and generated downloads stay in the browser; refresh clears this memory-only session.

1. Import and confirm the inventory mapping, then check values. Apply a previewed Label fill and explicit date conversion if needed.
2. In **6. Review export**, keep **Spreadsheet: protect formula-like cells** when preparing a file for spreadsheet inspection. Inspect the exact before/after safety examples in the receipt before downloading. Protection adds an apostrophe, including to negative quantities; this changes the exported representation. It does not convert dates or identifiers into spreadsheet text types. Import those columns as text to preserve their appearance.
3. Complete export stays disabled while rows fail validation. To retain partial progress, explicitly choose **Export accepted rows plus a separate rejected-row report**. For the supplied five-row sample, before repairs there is one accepted row and four rejected rows. After label fill and date conversion there are three accepted and two rejected rows: both duplicate-ID members remain unresolved. No duplicate is silently removed.
4. Choose **Prepare export for review**. Check the equation source = accepted + rejected, issue count, revision, safety changes and byte count. Preparation itself downloads nothing. The combined CSV output is capped at 40 MiB; overflow or cancellation publishes no partial downloads.
5. Download accepted CSV, rejected report and receipt JSON separately. Accepted CSV has the six destination fields. The rejected report contains stable row ID, physical source line, all reason codes, original cells as JSON and current mapped values. Unmapped columns are excluded from accepted CSV and retained in original rejected cells. A zero-rejected report contains only its header.
6. For a trusted machine importer requiring exact strings, select **Raw: exact strings, formula risk**, acknowledge the risk and prepare again. Do not open raw untrusted CSV in an application that evaluates formulas. CSV quoting alone is not formula protection. Spreadsheet protection is not guaranteed across all products and later save/reopen cycles.

Editing export choices or mappings, issuing another worker command or applying a repair removes the download links and revokes their object URLs. Prepare again for the current result. New source revisions reset export choices and consent. Downloaded files already on disk are ordinary files; later edits cannot update them.

Receipt v1 now includes a versioned `snapshot` alongside counts and safety choices:

- `revision` and `exportedAt` identify the worker revision and preparation time.
- `destination` contains the constrained inventory schema, including exact field order, scalar types and required/unique rules. Presentation-only requirement text is omitted.
- `recipe` is the same strict inventory recipe format as the recipe download: source headers and SHA-256 digest of original cells/IDs/source lines, positional mapping and only active ordered steps. Undone steps are absent.

To inspect or replay the receipt, open its JSON locally and save the `snapshot.recipe` object as a separate JSON file. Reimport the original CSV with the same delimiter/header settings, then follow the [recipe walkthrough](recipes.md) to preview and confirm that file. Source-bound manual edits and duplicate choices require the identical original. Bulk-only recipes may be reused on compatible headers under the existing replay rules. The snapshot schema is evidence of the rules used; importing custom schemas through the operator UI remains unfinished.

The receipt is local provenance, not a signature, tamper-proof proof, or hash of the CSV downloads. It contains source headers and literal repair values; handle it as sensitively as your source and keep it local. Spreadsheet-safe output can differ from validated source strings; the receipt records the safety mode and bounded examples. Current preparation validates replay before publishing any CSV/receipt; malformed mappings, cancellation, or the 4 MiB recipe limit publish no partial downloads. Original source cells are never overwritten by export.

## Reproduce the checks

Run `npm run check`, `npm test`, `npm run build` and `npm run test:e2e:local -- tests/export.spec.ts`. The two browser scenarios run in Chromium and WebKit locally: offline partial export with protected formula values and URL revocation, then fill/date repair to complete raw export preserving zeroes, negative quantities and quoted labels. Unit tests cover cancellation, stale revisions, output limits, malformed mappings, complete duplicate counts and CSV round trips. Required Linux CI must also run Firefox before integration. No spreadsheet execution test or measured 100k×20 browser performance is claimed.

After repairing the supplied sample label/date, use the [duplicate walkthrough](duplicate-review.md) to retain one member. It then exports four accepted rows and one original explicitly excluded duplicate, with consent for the separate report. All five source rows remain accounted for.
