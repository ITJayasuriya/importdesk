# Duplicate review query contract

Implemented locally; no user-facing duplicate resolution controls yet.

`GET_DUPLICATES` uses the current session/revision, a complete confirmed inventory mapping and a zero-based page (0–1999). The worker validates mapping and replies with matching request/session/revision, type `duplicates` and `{ page, groups, total, rows }`. `total` counts duplicate members, not groups or all source records. Each page contains at most 50 effective rows in original source order, retaining stable row IDs and physical source lines. A group can span pages. UI must use total/page navigation rather than the validation result's first 50 issue examples.

Keys compare exact strings: `0001`, `1` and `0001 ` are different. Empty/whitespace/missing keys are required-field problems and do not form duplicate groups. Ordered repairs participate in counting; original source cells remain available via `GET_ROWS`. No identifier coercion, fuzzy matching or row deletion occurs. A source with no duplicates returns zero totals and an empty page; an out-of-range member page also returns an empty page with complete totals.

The query is cancellable in both passes. Superseded requests publish no result; stale sessions/revisions fail. Like other worker commands, querying invalidates an outstanding repair preview. The worker stores no second dataset and replies with only one page. Counting still requires an O(n) scan and bounded-by-input ID map; no new performance claim is made.

## Retained-row preview and commit

`PREVIEW_DUPLICATE` accepts the same identity/mapping plus one `retainedRowId`. It requires an active duplicate member and returns `duplicate_preview` with an effective `retained` row, `affected` excluded-member count and at most 50 effective excluded examples. All matching members are captured by stable row ID inside the worker, including members outside the preview. The client never supplies an exclusion list. Exact strings, source order, source lines and immutable originals are preserved.

Apply using existing `COMMIT_REPAIR` with the preview request ID as `previewId`. Preview is single-use, bound to the current session/revision and invalidated by intervening commands. Revalidation completes before the worker atomically installs the recipe step and increments revision; cancellation leaves the prior state intact. The existing 100-step limit also covers duplicate decisions. Later cell repairs or mapping changes cannot widen the captured excluded IDs. New duplicates still require review. A new import clears all choices.

Validation totals include every source row. `excluded` counts intentional duplicate exclusions, included within `rejected`; each carries `asset_id:DUPLICATE_EXCLUDED`. Duplicate counting ignores excluded members. Export includes each excluded original in the rejected report, counts it in receipt `excluded`, and keeps `accepted + rejected = total`. Explicit partial-report consent is still required; exclusion does not silently enable a complete clean export. No original is deleted.

Next: accessible member navigation, explicit retained-row preview/commit controls, leave-unresolved choice and recipe import/undo. No user-facing duplicate resolution controls exist yet. Domain/worker tests and the real-worker Chromium/WebKit test verify retained-row selection, cancellation, stale/single-use previews, conservation and report preservation. Versioned recipe import and undo remain unfinished; this internal step shape is not a published import format.
