# Inventory recipe contract — version 1

The current branch exposes recipe download, import, bounded preview and explicit replacement in the browser. Ordered recipe undo/redo is available in Recipe history. The deployed inventory alpha includes recipe download/replay/history; consult STATUS.md for the current revision.

Recipes are UTF-8 JSON, at most 4 MiB, with exactly these properties:

File import rejects malformed UTF-8 before JSON validation or repair preview.
A UTF-8 BOM and valid Unicode (including a literal `�`) are supported; damaged
bytes are never silently converted into replacement values. Export the file as
UTF-8 and choose it again if decoding fails. Existing repairs remain available.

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

Fill/date-only recipes can replay on another file with exactly matching ordered headers and valid mapping. Duplicate selections and targeted manual edits are deliberately source-bound because row IDs describe logical positions, not persistent business entities across files. A changed source requires fresh duplicate review. The import controls explain this limit before preview.

## Worker sequence

1. Import/confirm the original through `IMPORT`.
2. `DOWNLOAD_RECIPE` with the current confirmed mapping returns a JSON Blob. Generation validates the whole current recipe and can be cancelled. It can reject mappings incompatible with existing steps.
3. On the target session, `PREVIEW_RECIPE` with JSON text validates the entire recipe and computes canonical validation counts. It returns the mapping, whether the recipe changes the current steps, the step count, bounded validation examples and before/after/excluded views for the first 50 original rows. These are the first source page, not an exhaustive change list. No active repair changes yet.
4. `COMMIT_REPAIR` with that preview's request ID revalidates and atomically **replaces** all active repairs, advancing the revision once. It does not append a second copy. An empty recipe can explicitly reset existing repairs. An identical step list cannot be committed as a new revision.
5. Export through the normal validated/safety-confirmed export path. Total accepted plus rejected remains the original source total.

Any intervening command invalidates a preview. Preview and commit cancellation, superseding commands, replaced sources, wrong sessions and obsolete revisions cannot partially install recipes. Commit/download/import failures leave the original and current repairs available. Hashing and JSON decoding run inside the worker, but the 100k×20 latency/cancellation budget has not yet been measured; these tests do not establish that performance gate.

`src/domain/recipe.test.ts`, `src/worker/recipe.test.ts` and `tests/recipe-worker.spec.ts` cover the contract. The operator journey is covered by `tests/recipe-review.spec.ts`. Linux Firefox CI, constrained custom schemas and later transform variants remain pending.

## Repair the sample and replay without assistance

1. Choose **Try inventory sample**, confirm comma/headers and import. Confirm the six suggested inventory mappings and choose **Check inventory values**. Four rows need attention.
2. Fill missing Label with **Spare stool**, preview and apply. Choose **Convert inspection dates**, explicitly choose **DD/MM/YYYY**, preview and apply.
3. Choose **Review duplicate rows**. Preview retaining line2, inspect the retained/excluded originals, then explicitly retain it. One row remains rejected because its original is preserved as an excluded duplicate.
4. Under **Save or replay a recipe**, choose **Prepare recipe download**, then **Download recipe JSON**. Save the file locally. It contains three ordered steps and the confirmed mapping, not a CSV backup.
5. Reopen the same sample as a fresh source and confirm/check its mappings again. Choose the downloaded JSON under **Choose recipe JSON**. Read and check **I understand this replaces all current repair steps**, then choose **Preview recipe replacement**.
6. Inspect the three proposed steps' combined effects in the first-five-row original/proposed table, the six positional mappings and totals:5source=4accepted+1rejected, including1excluded. Scroll the table horizontally on mobile to inspect all columns. No repairs have changed yet. The counts cover every source row; only the first50row examples are shown for larger files.
7. Choose **Replace with3recipe steps**. Focus returns to the recipe heading. Export through **Review export** with explicit accepted/rejected report consent. Spreadsheet mode is the default; raw mode requires a separate formula-risk acknowledgment. Accepted and rejected downloads together preserve all5source rows.

A mismatched mapping disables replacement: confirm the recipe's displayed columns in inventory mapping, recheck values and preview the JSON again. Any intervening worker command invalidates the preview; preview again to apply. A different file, consent edit or mapping edit also clears it. Recipes with identical current steps cannot be reapplied to manufacture a revision. An empty recipe explicitly resets repairs after the same consent and preview. Malformed/unsupported recipes and duplicate choices on a changed original fail without changing existing repairs. Keep the original CSV separately: refreshing clears all in-memory work, and the recipe alone cannot restore the source.

## Undo, redo and a new repair branch

After applying a repair, use **Undo last step** in Recipe history. It removes the last active recipe step and recomputes all validation rules; **Redo next step** restores it. Original cells never change. Duplicate exclusions undo and redo with their recipe step, so excluded originals rejoin validation and export counts when undone. Cancelling processing leaves the cursor and revision unchanged.

Downloads contain only active recipe steps, never undone steps. To try this on the sample, fill the missing label, undo it (four rejected rows again), then redo it (three). Undo once more, confirm the checkbox explaining how many redo steps will be discarded, preview a different replacement and apply. Redo is now unavailable; undoing the new repair requires new consent before another branch. You can still prepare recipe and CSV downloads without consenting to discard redo.

Imported recipe replacement also requires this extra consent when redo steps exist. It replaces the full ordered list and starts a new history; undo then walks backward through the imported steps. To retain the earlier recipe before replacement, download it first. No history survives refresh until opt-in session persistence is implemented.

`src/worker/history.test.ts` covers cursor bounds, stale revisions, cancellation, supersession, original preservation, duplicate counts and failed/successful branching. `tests/history.spec.ts` runs the actual worker through keyboard controls offline, verifies active-only downloads, accessible focus, recipe replacement consent, a new branch and 360px layout.

## Explicit string operations (inventory recipe version 1)

Recipe import also accepts these closed operations, applied in array order to
current effective values. Trim and exact-value mapping have dedicated mapped
controls. Manual cell edits currently use local JSON import, bounded before/after
preview and explicit replacement confirmation. Download a recipe first to obtain the original source
digest and confirmed mapping. Do not change those fields to force a replay.

```json
[
  { "operation": "trim", "column": 1 },
  { "operation": "map-value", "column": 2, "from": "equip", "to": "Equipment" },
  { "operation": "set-cell", "column": 1, "rowId": "row:3", "value": "Spare" }
]
```

`column` is a zero-based source position and must be mapped to an inventory field.
Trim uses JavaScript `String.trim()` (including Unicode whitespace) and never
creates absent cells. Exact-value mapping is case-sensitive and does not trim,
coerce identifiers, guess enum membership or evaluate expressions. Use one step
per declared value pair; mappings can deliberately chain in array order. An empty
string matches an existing empty cell, never an absent field. Replacement strings
may be empty; all parameters are bounded to 64 KiB UTF-8 per cell.

Manual cell edits target one existing stable row ID and require an identical
original source digest, just like duplicate selections. Changing a filename alone
does not change that digest; changing original cell content does. Trim and value
mapping alone can replay on another source with the same headers and valid mapping.
Every operation leaves the original intact, revalidates inventory rules, participates
in undo/redo and uses the existing spreadsheet-safe export choices. A mapping can
introduce new errors or duplicates; inspect the preview counts before applying.
Older builds reject these new operations rather than silently skipping them.

Manual cell editing controls are described in [manual-cell-edits.md](manual-cell-edits.md). They emit the existing version-1 `set-cell` step and retain source-bound replay.

## Contributor contract: schema-bound recipe v2

The domain API `readDestinationRecipe` / `replayDestinationRecipe` supports a
version-2 recipe with `destination` containing the complete constrained schema,
`source` containing headers and digest, `mapping`, and ordered `steps`. Every
schema field must have an explicit source-column index or `null`; unknown keys
are rejected. Required fields still need a mapping. The JSON limit is 4 MiB;
the normalized embedded schema is capped at 256 KiB UTF-8. Existing step, cell,
row and column bounds apply. No remote schema resolution or executable rules.

Replay checks date steps against mapped date fields and duplicate selections
against mapped unique fields, including multiple such fields. Row-specific
operations require the identical original digest; bulk operations can replay
on another original with the same headers. Explicit source formats, identifiers,
decimal precision and literal enum mappings remain unchanged. A schema ID does
not grant permission to treat another field type as a date or unique key.
The caller must show and confirm the embedded destination rules before replay;
never substitute a schema looked up by ID. Excluded row sets from all duplicate
steps must be passed to validation/export together as a row-to-field map, retaining
the mapped unique field responsible for each excluded row.

The domain and worker support schema-v2 preview, atomic commit/history and
schema-bound exports using the contracts below. The current UI still offers
inventory-v1 repair controls and read-only custom-schema inspection. PREVIEW_RECIPE
continues to reject v2; use the explicit destination commands. V1 replay shares
the same engine with built-in inventory rules. Operator mutation controls remain
unfinished; do not infer their availability from the worker contract.

## Worker inspection contract

Contributors can inspect a schema-v2 recipe against an imported original using
`INSPECT_DESTINATION_RECIPE`. This is a read-only contract for the forthcoming
schema confirmation UI. It invalidates an earlier repair preview just like other
intervening commands. It does not replace the active destination, change history,
increment the revision or authorize COMMIT_REPAIR.

```ts
worker.postMessage({
  type: "INSPECT_DESTINATION_RECIPE",
  requestId: "inspect-1",
  sessionId, // The currently imported worker session.
  revision, // Its current revision, including committed stock repairs.
  text: JSON.stringify(destinationRecipe), // Complete strict v2 recipe.
  page: 0,
  filter: { field: null, code: null },
});
```

Inspection replays only the supplied recipe against immutable originals; current
inventory repairs are not appended. The `destination_recipe_inspected` reply has
matching identity, `destination`, `mapping`, `stepCount` and `issues`. The latter
contains `page`, `filter`, filtered `total`, global `byCode` totals, and at most
50 issues in stable source/field order. Each issue includes stable row ID, physical
source line, destination field, reason code, repaired `rawValue` and exact
`originalValue`; `null` distinguishes absent cells from empty strings. It is an
issue count, not a count of rejected rows. No full dataset is returned.

Page is a zero-based integer0–99,999 (100krows×50fields maximum). Filter fields
must be declared in the embedded schema; reason codes use the canonical issue
codes. A page beyond the filtered count is empty. Counts remain global when a
field or code filter is selected. Exclusions use each ordered duplicate choice's
reviewed unique field. All rules are the same ones used by domain export.

Strict request-shape violations are ignored, consistent with other protocol
commands; invalid recipe JSON/rules/mapping/source selections or unknown field
filters produce an identity-bound error. A valid recipe may still contain
blocking data issues. CANCEL must match the active request/session/revision;
replacement/import/intervening commands suppress obsolete replies. The UI must
also use matchesReply before displaying results. An inspection reply is never a
committable inventory preview, even when it contains zero issues.

Reproduce the boundary with `src/worker/destination-recipe.test.ts` and the real
module-worker `tests/destination-worker.spec.ts`. They exercise stale/cancelled
jobs, strict mappings, explicit value transforms, multi-key exclusion provenance,
exact identifiers/decimal strings, bounded pages and unchanged originals. Operator
schema confirmation is available for inspection. The custom recipe operator workflow
below now supports replacement/history/export; custom step authoring and persistence
remain unfinished.

## Atomic schema-v2 worker mutation and export

After importing a source, send `PREVIEW_DESTINATION_RECIPE` with the current
identity and complete recipe `text`. The `destination_recipe_preview` reply
contains the exact destination/mapping, `stepCount`, validation `result` and up to
50 original/repaired row examples with exclusion flags. Preview replays against
immutable originals; it never appends the current recipe. Data issues may remain.

Show the declared rules, mapping, counts and before/after examples before sending:

```ts
worker.postMessage({
  type: "COMMIT_DESTINATION_RECIPE",
  requestId: "apply-1",
  sessionId,
  revision,
  previewId: preview.requestId,
  replaceCurrent: true, // Explicit user consent to replace destination and ALL history.
});
```

This consumes the preview once, revalidates and atomically publishes destination,
mapping, full recipe, cursor and incremented revision. Failed/cancelled work leaves
the prior state intact. Every intervening command invalidates a pending preview;
retry after missing consent requires a new preview. Replacement includes inactive
redo steps and may intentionally install an empty recipe. The reply type is
`destination_recipe_committed`, with committed `destination`/`mapping`, `newRevision`, `result`, `stepCount` and
`redoCount`. Update UI revision only on a matching reply.

`MOVE_DESTINATION_HISTORY` accepts `direction: "undo" | "redo"`, revalidates the
active prefix and returns the same committed reply. It accepts no caller mapping;
the committed embedded rules remain authoritative. Inventory mutation/export
commands fail while a custom destination is active. Reimporting the source resets
both workflows atomically; a failed import preserves the prior session.

| Command                       | Additional request properties     | Reply                                                 |
| ----------------------------- | --------------------------------- | ----------------------------------------------------- |
| `GET_DESTINATION_ISSUES`      | `page`, `filter: { field, code }` | `destination_issues` with bounded `result`            |
| `DOWNLOAD_DESTINATION_RECIPE` | none                              | `destination_recipe_downloaded` with JSON `file` Blob |
| `EXPORT_DESTINATION`          | `options: { mode: "spreadsheet"   | "raw", allowPartial: boolean }`                       | `destination_exported` with clean/rejected Blobs and receipt |

All commands carry the three current identity fields. Download/export recipes are
strict v2, contain only active steps and bind the actual original digest. Export
revalidates and applies the same 40MiB combined CSV limit, formula safety policy
and explicit partial-export consent as inventory export. The receipt snapshot
contains exact destination, replayable v2 recipe, revision and preparation time.
It is local, unsigned and contains literal repair parameters. Save it deliberately;
it is not a CSV hash, server upload or durable browser session.

Multi-key duplicate exclusions retain each row's reviewed unique field across
issues, history, rejected reports and receipt replay. Reproduce with
`npm test` and `npm run test:e2e:local`; Linux CI additionally runs Firefox. The real
worker test commits, undoes, downloads and replays a custom receipt, verifies
identical CSVs and conserved counts, and checks that no payload requests occurred.

## Custom destination operator walkthrough

Import `fixtures/parts.csv` with comma delimiter and headers. The optional schema
inspection can use `fixtures/parts-schema.json`; it does not activate a recipe.
Under **Replay a custom destination recipe**, choose `fixtures/parts-recipe.json`.
Confirm replacement of the active destination, rules and all repair history, then
choose **Preview custom recipe replacement**. Inspect the embedded Parts rules,
source-column mapping (Notes is unmapped), counts and original/proposed exact cells.
Choose **Replace with 1 recipe steps** only after reviewing them.

The fixture's exact `ready` → `Ready` map changes Status while preserving Serial
`000001` and the long decimal string. Browse issues, undo and redo the step, or prepare
a custom recipe download. Recipe downloads contain the active prefix only. Complete
export remains blocked if Cost is invalid; explicitly choose accepted rows plus the
rejected report, then prepare the export and download its CSVs/receipt. No link saves
anything automatically. Original cells remain available in the source table.

A portable map/trim/fill/date recipe can use matching source headers despite a
different digest; the all-zero digest in this fictional fixture is deliberately a
placeholder. Downloads and receipt recipes bind the actual source digest. Manual
cell/duplicate choices require the identical original digest. To replay a receipt,
save its `snapshot.recipe` as JSON, reimport the identical source, select that JSON,
preview and replace again. Counts and exact exported strings must agree. Invalid or
oversize JSON keeps the current in-memory session intact and exposes an error.

Custom replacement resets the entire history, including redo. Inventory controls
are hidden while a custom session is active; reimport the original to return to
inventory. There is no custom step-authoring form yet: edit a strict v2 recipe or
use the supplied fixture, then preview it. Neither workflow persists across refresh.

Worker-side custom step authoring and the remaining operator integration contract
are documented in [custom-step-authoring.md](custom-step-authoring.md).

## Headerless files with varying record widths

Generated names cover every column present in any record, including columns first
seen on a later source page. Missing cells remain absent; the parser does not pad
or shift rows. Explicit header rows are preserved without adding invented headers.

Before the 30 December correction, generated names used only the first record.
Old recipes or local saved copies for a headerless file with later wider records
can fail header/source validation on the corrected build. The old saved record is
retained: download its original and recipe backups, re-import with headers disabled,
remap and preview the intended repairs. Do not bypass the source check for targeted
row steps. Uniform-width and explicitly headed sources keep their identity bytes.
