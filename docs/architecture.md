# Ownership and trust boundaries

ImportDesk is one static browser application with one processing worker. There is
no hosted database, account, upload transport, service worker or executable recipe
plugin. Production resources load from the application origin; the shipped CSP
blocks network connections. Deployment enforcement is a separate verification gate.

| Owner                         | State and responsibility                                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/worker/handler.ts`       | Immutable parsed source and original Blob, import options, full repair history/cursor, committed destination, single-use previews and revision |
| `src/domain/`                 | Canonical parsing, mapping, scalar rules, duplicates, deterministic repairs, replay, issues and revalidated export                             |
| `src/app/ImportWorkbench.tsx` | Worker lifecycle, current command identity, bounded source page/results, workflow and focus; no full row store                                 |
| `src/features/`               | Native forms, consent, bounded inspectors and download links; revoke Blob URLs on change/unmount                                               |
| `src/storage/`                | Explicitly requested IndexedDB save/load/clear, strict snapshot recovery, origin-wide serialization                                            |

Commands are runtime-checked before dispatch. Every request/reply carries request,
session and revision identity. React accepts only its active identity; the worker
checks the committed revision for source-dependent commands. A newer job or matching
cancel invalidates older work. Computation yields between bounded batches, and
publication follows a final cancellation check. Imports/restores publish complete
source/context/history together; failed replacements leave the old session intact.
Cancellation is cooperative, not hard preemption of synchronous platform operations.
Confirmed restart remounts the in-memory workbench as one unit and replaces its
worker. Cleanup invalidates command identity, detaches listeners and terminates
the old instance; no long list of partial state resets is used. Fatal startup,
worker error, message deserialization or send failures disable unavailable
commands, remove source-dependent results and focus a bounded recovery error.
The saved copy is outside this reset boundary. Restart waits for an in-flight
saved-session operation; storage is never cleared as worker recovery. Static
worker assets may need network retrieval before a restart succeeds offline.

`repairedRow` derives current values from immutable originals plus the active history
prefix. Undo/redo moves the cursor. A new branch requires redo-discard consent.
Bulk transforms can replay against compatible headers; targeted cell/duplicate steps
require the same source digest and stable logical row IDs. Physical CSV line numbers
remain distinct from logical record numbers. Receipts bind the exact destination,
active recipe, revision and counts; they are unsigned provenance, not certification.

All rules share `validateDestination`, including inventory adapters, issue paging
and export. Avoid adding a second validation loop to a component or another copy of
the dataset. Exports revalidate the selected revision and preserve rejected originals.
Spreadsheet safety and raw machine-import representation are explicit choices;
quoting alone is not formula protection. Schema1 and recipe v1/v2 are constrained data,
with closed properties/operations and no evaluated formulas, remote refs or regexes.

No database opens at app startup. Explicit save/load/clear hold the same origin-wide
WebLock through validation and transaction; clear cannot race an earlier save into
resurrecting it. A stored snapshot contains original bytes, import options, complete
destination recipe v2 and cursor, including redo. Main-thread storage validation uses
the same parser/replay contracts; it does not install rows into React. The worker
then restores atomically from the validated original. Quota failure keeps the open
workbench and previous saved record. Corrupt/newer formats remain available for
explicit unvalidated recovery downloads, never an automatic reset. See
[saved-sessions.md](saved-sessions.md) for the rollback/storage contract.

See [IMPLEMENTATION.md](IMPLEMENTATION.md) for rejection limits,
[PERFORMANCE.md](PERFORMANCE.md) for measured scope and memory caveats,
[review-2026-12-26.md](review-2026-12-26.md) for the latest whole-project audit,
and [STATUS.md](STATUS.md) for the difference between local, integrated and deployed
work. Boundaries are implemented; v1 release gates remain open.

Source replacement uses the same atomic worker installation as the first import.
The extracted SourceImport view owns settings/confirmation; its settings lifetime
is keyed to selected file and source/revision. Workbench retains the candidate file
for accepted-restore cleanup. New source installation needs explicit replacement
consent in the UI; failed/cancelled parsing retains the previous confirmed worker
session. Saved storage is never an import side effect.

Physical `Source.headers` and ragged original cells remain the recipe identity.
`sourceColumnNames` derives complete positional mapping/display names, extending
short header rows with `Extra column N` only in presentation and column bounds.
Import/restore replies use those names across every page; recipes, digests and
stored original bytes keep physical headers. One bounded row-width pass at the
command/validation boundary avoids another cached state or a snapshot migration.
