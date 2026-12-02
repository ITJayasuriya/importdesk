# Preview explicit date repairs and prepare validated local CSV exports

Inspection dates such as 01/02/2026 require an explicit DD/MM/YYYY or MM/DD/YYYY choice. Add previewed strict ISO conversion through the cancellable revision-bound repair pipeline, preserving originals and revalidating all inventory rules.

Add the export domain and worker contract: validate the final repaired snapshot, block unresolved complete exports, explicitly partition accepted/rejected rows, preserve IDs/original rejected cells and produce matching local CSV Blobs plus a receipt. Raw mode preserves strings; spreadsheet mode prefixes formula/control triggers and exposes bounded change examples. Combined output is capped at 40 MiB. Add explicit partial-export consent, raw-mode acknowledgment, exact safety-change review and separate accepted/rejected/receipt download links. Commands, mapping/option changes and revision replacement invalidate links and revoke their object URLs. The supplied inventory still needs duplicate resolution; this does not close #7.

Self-review: docs/review-2026-11-29.md and docs/review-2026-12-01.md. No packages/workflows changed. Required Linux quality including Firefox must pass on the final reviewed head before normal SHA-bound merge. No independent approval claimed.

Validation: 44 unit tests; check/build; 18 existing Chromium/WebKit journeys (including worker Blob cases) plus four affected offline export cases. Date controls previously inspected at desktop/360px; export desktop/360px screenshots inspected; receipt keyboard focus and axe passed. Cancellation, stale revisions, counts, raw round trips, formulas and output limits covered. No 100k×20 performance or spreadsheet execution guarantee claimed.

## Final local duplicate workflow (2 December)

The current branch also includes bounded duplicate pages, explicit retained-row preview/apply, stable-ID exclusions preserved in rejected reports, and accessible UI. The full synthetic sample journey now yields four accepted rows plus one original excluded duplicate after label/date repair, with explicit partial-export consent. Contributor steps are in duplicate-review.md. Versioned recipe replay/undo, persistence and remaining v1 scope are still unfinished.

Current product revision: f298e0c. Validation: check/build, 54 units, full 28 Chromium/WebKit cases; final four affected cases passed after singular-button-label correction. Desktop/360px preview/apply screenshots inspected; axe/offline/keyboard/CSV roundtrip covered. Main76.52kB gzip/worker125.35kB raw. Self-review recorded in review-2026-12-02.md; no unresolved structural finding. Required Linux CI/Firefox is unrun and must pass before merge. Live stays aeadad60c567; prior exact branch-push rejection has not been retried. Do not claim deployed software, independent approval or v1 completion.
