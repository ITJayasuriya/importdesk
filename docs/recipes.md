# Inventory recipe contract — version 1

This is the tested domain/worker contract. Recipe download/import controls and undo/redo are still pending; the current browser UI does not expose these commands. No full recipe workflow completion is claimed.

Recipes are UTF-8 JSON, at most 4 MiB, with exactly these properties:

```json
{
  "version": 1,
  "schema": "inventory-v1",
  "source": {
    "headers": [
      "asset_id",
      "label",
      "category",
      "location",
      "inspection_date",
      "quantity"
    ],
    "digest": "0000000000000000000000000000000000000000000000000000000000000000"
  },
  "mapping": {
    "asset_id": 0,
    "label": 1,
    "category": 2,
    "location": 3,
    "inspection_date": 4,
    "quantity": 5
  },
  "steps": [
    { "column": 1, "value": "Unlabelled equipment" },
    { "column": 4, "format": "DD/MM/YYYY" }
  ]
}
```

The example digest is a placeholder, not the hash of a fixture. `DOWNLOAD_RECIPE` computes the actual SHA-256 over `JSON.stringify` of the worker's parsed immutable source (headers, rows, IDs, source lines and original string cells). It does not transmit data or put it into storage. Recipes themselves contain replacement values and potentially sensitive header names; handle their downloads as local user data, not diagnostics.

Columns are zero-based positions in the exact ordered source headers, including duplicate names. All six inventory mappings must be distinct and available. Mapping suggestions are never accepted implicitly. Fill steps require a non-whitespace replacement of at most 64 KiB UTF-8. Date steps must address the mapped inspection date and choose exactly `DD/MM/YYYY` or `MM/DD/YYYY`; invalid/absent/already-ISO values remain unchanged. Unknown keys, versions, operations, regexes and executable properties are rejected. Up to 100 ordered steps are supported.

A duplicate step contains `column`, `retainedRowId` and `excludedRowIds`, for example `{ "column": 0, "retainedRowId": "row:1", "excludedRowIds": ["row:2"] }`. It must address mapped Asset ID. All duplicate steps require an identical original-source digest. The worker recomputes each exact-key selection against preceding effective steps and compares the complete ordered exclusion list. Imported JSON cannot select arbitrary unrelated rows for exclusion. Exclusions remain in rejected reports with full original cells and `DUPLICATE_EXCLUDED`; they are never deleted.

Fill/date-only recipes can replay on another file with exactly matching ordered headers and valid mapping. Duplicate selections are deliberately source-bound because row IDs describe logical positions, not persistent business entities across files. A changed source requires fresh duplicate review. This limit must be explained by the future import controls.

## Worker sequence

1. Import/confirm the original through `IMPORT`.
2. `DOWNLOAD_RECIPE` with the current confirmed mapping returns a JSON Blob. Generation validates the whole current recipe and can be cancelled. It can reject mappings incompatible with existing steps.
3. On the target session, `PREVIEW_RECIPE` with JSON text validates the entire recipe and computes canonical validation counts. It returns the step count, bounded validation examples and before/after/excluded views for the first 50 original rows. These are the first source page, not an exhaustive change list. No active repair changes yet.
4. `COMMIT_REPAIR` with that preview's request ID revalidates and atomically **replaces** all active repairs, advancing the revision once. It does not append a second copy. An empty recipe can explicitly reset existing repairs. An identical step list cannot be committed as a new revision.
5. Export through the normal validated/safety-confirmed export path. Total accepted plus rejected remains the original source total.

Any intervening command invalidates a preview. Preview and commit cancellation, superseding commands, replaced sources, wrong sessions and obsolete revisions cannot partially install recipes. Commit/download/import failures leave the original and current repairs available. Hashing and JSON decoding run inside the worker, but the 100k×20 latency/cancellation budget has not yet been measured; these tests do not establish that performance gate.

`src/domain/recipe.test.ts`, `src/worker/recipe.test.ts` and `tests/recipe-worker.spec.ts` cover the contract. Linux Firefox CI, accessible recipe controls, undo/redo, constrained custom schemas and later transform variants remain pending.
