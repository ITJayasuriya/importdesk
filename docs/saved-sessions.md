# Saved session contract (foundation, not yet exposed in the workbench)

`src/storage/sessions.ts` supplies explicit save/load/clear operations. Importing
it does not open IndexedDB. Saving requires consent on each invocation; there is
no automatic save, permission remembered in localStorage, or network transport.
The existing Dexie dependency is used without changing the lockfile.

Database `importdesk-sessions`, version 1, has one `sessions` store keyed by `id`.
`current` is the single saved workbench. Each record contains a version-1 snapshot:
original name, original UTF-8 bytes and MIME type, explicit delimiter/header options,
canonical version-2 destination recipe with full history, and active cursor.
Derived rows and validation results are never saved. Byte arrays avoid the observed
WebKit Blob/File IndexedDB serialization failure; the public snapshot boundary
uses an immutable Blob. Conversion transiently adds one input-sized buffer.

A restore reparses the bounded original, verifies its digest even without targeted
steps, confirms exact headers/mapping, and replays the entire history including redo
through canonical rules. No repair overwrites original cells. Unsupported versions,
invalid cursors, changed bytes or invalid selections cannot become a ready session.
The read returns missing, ready, or corrupt. Corrupt results retain unknown raw
stored data; repeated reads do not reset it. Database access failures reject instead
of being mislabeled as corruption. No migration from an older shipped format exists;
a future database/snapshot version requires explicit migration and rollback tests.

Save validates before opening a transaction. An atomic replacement either commits
or leaves the previous record unchanged. Quota failure reports unsaved data and
instructs the caller to retain the in-memory session and export backup. Clear is
an independent user action, never implicit recovery. Browser storage can be evicted;
it is a convenience, not a backup guarantee.

Run `npm test` and `npm run test:e2e:local -- tests/sessions.spec.ts` on this Mac.
The browser test uses real IndexedDB, reloads, injects a quota exception at the
object-store write, denies storage access, injects an unsupported record, verifies
raw bytes survive repeated reads, and explicitly clears. It is a deterministic
fault simulation, not a measurement of a physically full device. Linux CI must
also run Firefox. No storage operations are reachable in the production UI yet.

## Next integration gates

Keep original Blob/options and full recipe/cursor in the worker. Add revision-bound
save/reopen commands without passing the full dataset through React. Validate and
recompute before atomically replacing a confirmed workbench; reject obsolete replies
and cancelled restores. Serialize clear/save and handle multi-tab writers explicitly.
Add opt-in consent, unsaved/error states, storage-use display, explicit clear and
portable backup/recovery downloads to the UI. Reopening must work offline after
loading the app, with keyboard/error-focus and privacy assertions. Do not claim
M3 complete until those operator journeys pass. Recheck the 100k envelope including
snapshot digest/replay and temporary byte-buffer memory before release.

## Worker snapshot/restore contracts

PREPARE_SESSION requires the current session/revision and an inventory mapping;
custom destinations use their committed mapping instead. It returns original Blob,
name/options, source-bound full v2 recipe and cursor, without writing storage.
The original is a Blob transfer, not a second parsed dataset for React state.
RESTORE_SESSION requires explicit replaceCurrent and the current identity/revision,
or revision zero in an empty worker. It reparses/validates full redo then reuses
that source for active validation, publishing one atomic replacement with a new
revision and at most50original rows. Invalid/cancelled/superseded restores leave
the prior source/history/revision intact. Inventory snapshots restore through the
same destination-command path as other embedded schemas. No storage commands or
UI controls are installed yet; caller-side durable writes still need serialization.
Tests: src/worker/sessions.test.ts and tests/session-worker.spec.ts. The browser
roundtrip is online after reload; it proves local data processing, not offline app
reopening or a cache strategy.

## Storage ordering across tabs

Save/load/clear acquire the exclusive origin-wide Web Lock
`importdesk-saved-session`. Validation and byte conversion occur inside the lock,
so a clear queued behind a save runs after that save commits or fails. Locks are
released on completion/failure/tab closure. Each subsequent explicit save is an
intentional replacement; this is serialization, not collaborative conflict merging.
Browsers without Web Locks reject before opening IndexedDB. There is no in-tab-only
fallback that pretends to protect other tabs. Error messages keep the memory
workbench/export available. The two-tab browser regression holds the lock, queues
save then clear, checks both are pending, releases, and verifies missing data.
