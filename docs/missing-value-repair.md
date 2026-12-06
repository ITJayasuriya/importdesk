# Missing-value repair contract

Mapped repairs use an explicit before/after preview. The inventory alpha also supports duplicate review, clean/rejected export and versioned recipe replay; full v1 is unfinished.

## Try the sample

1. Import the synthetic inventory and confirm its six destination mappings.
2. Choose **Check inventory values**: five source rows, one passing and four needing attention (two duplicate-ID rows, one ambiguous date and one empty label).
3. In **Repair mapped values**, choose **Fill missing values**, then leave **Destination field** as Label and enter `Spare stool`.
4. Choose **Preview replacement**. Inspect source line 5: `(empty)` → `Spare stool`; one affected cell. Editing either parameter removes the preview and requires a new preview.
5. Choose **Apply 1 replacements**. Focus moves to the repair heading. Inventory results now show two passing rows and three needing attention: the two duplicate-ID rows and ambiguous date. The source preview still contains the original empty label.
6. Preview the same replacement again: zero affected cells; Apply is disabled. Refresh clears the session and all repairs.

The sample's duplicate ID, ambiguous date and formula-like label remain unresolved at this point. The validation result is not a spreadsheet-safety guarantee. Continue with explicit date conversion below, then the duplicate-review and export controls; see [the recipe walkthrough](recipes.md) for the complete sample journey.

## Data and concurrency

- A fill targets a confirmed source-column position. It affects only absent, empty or JavaScript `trim()` whitespace-only current values. Replacement text is preserved literally, including surrounding whitespace; an all-whitespace replacement is rejected.
- Original arrays, stable row IDs and physical source lines never change. Short records retain absent intermediate columns. Each current row is derived by ordered repair steps; no second complete dataset is stored or sent to React.
- The worker checks mapping and a 64 KiB UTF-8 replacement limit. This alpha caps in-memory steps at 100. UI only receives counts and at most 50 exact examples.
- `PREVIEW_FILL` returns a request-bound preview. `COMMIT_REPAIR` consumes that preview ID once at the same session/revision. Any intervening worker command invalidates it. Stale revisions, zero-change previews and unmatched preview IDs cannot commit.
- Apply recomputes all inventory rule counts against candidate steps, yielding every 500 rows. Cancellation or replacement before completion cannot publish a mutation. Only successful completion installs the steps and increments the source revision together.
- `GET_ROWS` always returns original rows. Inventory validation includes applied steps, including global unique-ID checks. Mapping edits clear UI results and require confirmation/revalidation; prior fills remain attached to their original source positions.
- Undo/redo, versioned inventory recipes and validated clean/rejected export are available. Manual-cell operations are supported in imported recipes; dedicated manual controls, configurable schemas and opt-in persistence remain unfinished.

## Verification

`src/domain/repair.test.ts` covers deterministic previews, unchanged originals and identifiers/dates, absent intermediate fields, UTF-8 limits, invalid mapping, cancellation and bounded examples. `src/worker/handler.test.ts` covers preview-required application, revision changes, repeated commits, immutable source pages and cancelled preview/commit jobs. `tests/repair.spec.ts` exercises the offline keyboard journey, parameter invalidation, post-apply focus, unchanged originals, zero-change handling, axe, console errors and desktop/360px screenshots. Linux CI must pass all three browser engines before merge. No measured 100k×20 performance or assistive-technology pass is claimed.

## Explicit inspection-date conversion

After checking mappings, choose **Convert inspection dates** in **Repair operation**. Choose **DD/MM/YYYY** for day first or **MM/DD/YYYY** for month first. The wrapping interpretation example shows exactly what `01/02/2026` means. Preview before applying: the inventory sample changes source line 3 to `2026-02-01` for day first, or `2026-01-02` for month first. Choosing another format invalidates the preview.

Only exact two-digit slash dates with a real Gregorian date convert. No trimming, format guessing, timezone conversion or date rollover occurs. Existing ISO dates and invalid/missing values stay unchanged. The format applies to all matching inspection dates in the confirmed mapped source column; mixed date conventions require separate review and must not be assumed safe. Invalid values remain validation issues. A second identical preview has zero changes. Filling the sample label and converting its date leaves only the two duplicate-ID rows unresolved.

`PREVIEW_DATE` validates the format at the worker boundary and shares `COMMIT_REPAIR`, cancellation, revision checks and bounded examples with missing-value fills. Step order matters: filling a missing date with slash text and then converting differs from converting before filling. Original values and source identities never change. Public recipe replay and undo/redo preserve the same ordered-step semantics.

## Trim a confirmed mapped field

After validation, select **Trim surrounding whitespace** in **Repair operation**.
Choose one **Destination field** and **Preview trimming**. Inspect the affected
count and up to 50 exact before/after examples. Only choose **Apply N replacements**
when the scope is correct. Changing the field or operation invalidates that preview.

Trimming uses JavaScript `String.trim()`, including Unicode whitespace. It leaves
internal spaces, leading zeroes and absent cells intact. Every matching current
value in the selected mapped source column is considered. For example, an asset ID with surrounding spaces, `" 0001 "`,
becomes `0001`; if another row already has `0001`, both now fail uniqueness.
Apply rechecks every inventory rule; it never resolves new duplicates silently.
Original source pages remain unchanged. **Undo last step** restores the prior
validation state; redo and fresh redo-discard consent follow the history contract.
Downloaded recipes record `{ "operation": "trim", "column": N }` using the confirmed
zero-based source position and replay through the same deterministic transform.

## Map an exact current value

After confirming mappings and checking inventory values, choose **Map exact value**
and a **Destination field**. Enter **Exact current value** and **Replacement value**,
then choose **Preview value mapping**. Review the affected count and before/after
examples; **Apply N replacements** revalidates all inventory rules. Editing the
field, either string or operation clears the preview. A zero-change preview cannot
apply. Each command uses the current mapped source position, not a guessed header.

For example, in the inventory sample map Category from `equipment` to `Equipment`
only if those are the exact source and destination values you intend. Case and
surrounding whitespace are significant; no fuzzy match, trimming, identifier
coercion or enum-membership inference occurs. Empty source text matches present
empty cells, never absent fields. Empty replacement deliberately clears every
matching value; preview marks it `(empty)` and required-field errors may increase.
Both strings are limited to 64 KiB UTF-8 by the same validator as recipe import.

Use one step per declared pair. Steps operate on preceding repairs, so mappings
can chain. Mapping keys can create duplicates: no row is silently retained or
removed. Preview lists at most 50 changed cells, while apply revalidates all rows.
Original pages remain unchanged; undo/redo and versioned recipe download/replay
use the same canonical `map-value` operation. Mapping alone can replay against
another file with matching headers/mapping; any manual or duplicate row selections
in the same recipe still require the identical original-source digest.
