# Duplicate review query contract

Implemented locally; no user-facing duplicate resolution controls yet.

`GET_DUPLICATES` uses the current session/revision, a complete confirmed inventory mapping and a zero-based page (0–1999). The worker validates mapping and replies with matching request/session/revision, type `duplicates` and `{ page, groups, total, rows }`. `total` counts duplicate members, not groups or all source records. Each page contains at most 50 effective rows in original source order, retaining stable row IDs and physical source lines. A group can span pages. UI must use total/page navigation rather than the validation result's first 50 issue examples.

Keys compare exact strings: `0001`, `1` and `0001 ` are different. Empty/whitespace/missing keys are required-field problems and do not form duplicate groups. Ordered repairs participate in counting; original source cells remain available via `GET_ROWS`. No identifier coercion, fuzzy matching or row deletion occurs. A source with no duplicates returns zero totals and an empty page; an out-of-range member page also returns an empty page with complete totals.

The query is cancellable in both passes. Superseded requests publish no result; stale sessions/revisions fail. Like other worker commands, querying invalidates an outstanding repair preview. The worker stores no second dataset and replies with only one page. Counting still requires an O(n) scan and bounded-by-input ID map; no new performance claim is made.

Next: accessible member navigation, explicit retained-row preview/commit, unresolved choice and recipe/undo integration. Excluded members must stay preserved and accounted for in export reports/receipts; this query alone does not resolve any blocking error. Domain/worker tests and `tests/duplicates-worker.spec.ts` exercise this contract.
