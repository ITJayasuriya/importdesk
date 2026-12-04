# Duplicate review query contract

Implemented on the local implementation branch; the deployed demo remains at the revision recorded in STATUS.md.

`GET_DUPLICATES` uses the current session/revision, a complete confirmed inventory mapping and a zero-based page (0–1999). The worker validates mapping and replies with matching request/session/revision, type `duplicates` and `{ page, groups, total, rows }`. `total` counts duplicate members, not groups or all source records. Each page contains at most 50 effective rows in original source order, retaining stable row IDs and physical source lines. A group can span pages. UI must use total/page navigation rather than the validation result's first 50 issue examples.

Keys compare exact strings: `0001`, `1` and `0001 ` are different. Empty/whitespace/missing keys are required-field problems and do not form duplicate groups. Ordered repairs participate in counting; original source cells remain available via `GET_ROWS`. No identifier coercion, fuzzy matching or row deletion occurs. A source with no duplicates returns zero totals and an empty page; an out-of-range member page also returns an empty page with complete totals.

The query is cancellable in both passes. Superseded requests publish no result; stale sessions/revisions fail. Like other worker commands, querying invalidates an outstanding repair preview. The worker stores no second dataset and replies with only one page. Counting still requires an O(n) scan and bounded-by-input ID map; no new performance claim is made.

## Retained-row preview and commit

`PREVIEW_DUPLICATE` accepts the same identity/mapping plus one `retainedRowId`. It requires an active duplicate member and returns `duplicate_preview` with an effective `retained` row, `affected` excluded-member count and at most 50 effective excluded examples. All matching members are captured by stable row ID inside the worker, including members outside the preview. The client never supplies an exclusion list. Exact strings, source order, source lines and immutable originals are preserved.

Apply using existing `COMMIT_REPAIR` with the preview request ID as `previewId`. Preview is single-use, bound to the current session/revision and invalidated by intervening commands. Revalidation completes before the worker atomically installs the recipe step and increments revision; cancellation leaves the prior state intact. The existing 100-step limit also covers duplicate decisions. Later cell repairs or mapping changes cannot widen the captured excluded IDs. New duplicates still require review. A new import clears all choices.

Validation totals include every source row. `excluded` counts intentional duplicate exclusions, included within `rejected`; each carries `asset_id:DUPLICATE_EXCLUDED`. Duplicate counting ignores excluded members. Export includes each excluded original in the rejected report, counts it in receipt `excluded`, and keeps `accepted + rejected = total`. Explicit partial-report consent is still required; exclusion does not silently enable a complete clean export. No original is deleted.

The user-facing controls below support navigation and explicit retention. Leave a group unresolved by making no choice. Recipe import/undo remain next. Domain/worker tests and the real-worker Chromium/WebKit test verify retained-row selection, cancellation, stale/single-use previews, conservation and report preservation. Versioned recipe import and undo remain unfinished; this internal step shape is not a published import format.

## Repair the documented inventory sample

1. Import **Try inventory sample**, confirm delimiter/header settings and the six inventory mappings, then **Check inventory values**.
2. In **4. Repair mapped values**, preview and apply a Label fill of `Spare stool`. Choose **Convert inspection dates** with **DD/MM/YYYY**, inspect `01/02/2026` → `2026-02-01`, then apply. Two unresolved duplicate members remain.
3. In **5. Review duplicate identifiers**, choose **Review duplicate rows**. Inspect both `000123` members, including their location and quantity. Tables scroll horizontally on small screens; their scroll regions accept keyboard focus. Longer files use **Previous/Next duplicate page**; a group can span pages.
4. Choose **Preview retaining line 2** to retain the folding chair. Inspect the retained row and line 6 (`Spare chair`) under **Rows to exclude**. No choice is applied until **Retain line 2 and exclude 1 row**. Previewing another member replaces this choice; another worker command invalidates it. To leave duplicates unresolved, do not apply.
5. After apply, review counts: five source rows, four passing and one explicitly excluded. **Review duplicate rows** now reports no unresolved duplicate identifiers. The original source table still has both `000123` rows. Undo/recipe replay are unfinished; reimport to start over.
6. In **6. Review export**, retain spreadsheet protection for the formula-like sample label. Explicitly choose **Export accepted rows plus a separate rejected-row report**, then **Prepare export for review**. The receipt must show four accepted, one rejected and one explicit duplicate exclusion. Download both files. Clean CSV contains one `000123`; rejected report preserves the original line 6 cells and `DUPLICATE_EXCLUDED`. No original disappears. This intentionally partial export does not mean all five rows became clean.

Reproduce with `npm run test:e2e:local -- tests/duplicate-review.spec.ts`: Chromium/WebKit verify the offline sample journey, exact leading-zero identifier/date/label preservation, accepted/rejected download round trips, keyboard activation and focus, axe, 360px containment, preview/mapping invalidation, 101-member cross-page choice and a 50-example cap. Firefox remains a Linux CI gate. Recipe replay, persistence and measured 100k×20 performance remain unfinished.
