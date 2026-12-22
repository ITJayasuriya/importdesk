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
