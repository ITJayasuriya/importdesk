# Saved sessions and recovery

Implemented on the local feature branch; the live demo still runs aa5fa66729fb
until the current PR is integrated and deployed. Nothing is uploaded. Saving is
optional and never automatic. Do not save confidential CSVs on a shared device.

## Save the inventory fixture

1. Follow the README inventory walkthrough through confirmed mapping and
   **Check inventory values**. You can save before or after repairs.
2. In **Save on this device**, check **I allow saving the original file and
   repair history on this device**, then choose **Prepare session save**.
3. Review the original filename, active/total step counts and import settings.
   Download **original backup** and **full history recipe**. Original bytes are
   unchanged, including quoted newlines, BOM and identifiers. The backup's
   generic filename does not change those bytes.
4. Choose **Save prepared session**. Only “Save completed” confirms a successful
   write. It atomically replaces the one saved copy for this browser origin.
   Subsequent repairs require a new prepare/save. Any worker command or mapping
   edit invalidates the prepared save. Clearing consent does not delete an
   already saved copy.
5. Reload. The app opens without reading IndexedDB. Choose **Inspect saved
   session** to validate the saved original, schema, full recipe and cursor.
6. Inspect filename/destination and active/redo counts, confirm replacement of
   the open workbench and all undo/redo history, then **Reopen saved session**.
   The existing worker publishes the complete validated replacement together.
   Original rows, rules, issue browsing, undo/redo and safe exports are available.
   Inventory saves reopen through the destination workflow, including custom
   scalar and duplicate authoring. Re-import to use the inventory-specific forms.

The full recipe backup includes undone steps. To restore using portable files,
import the original with the displayed delimiter/header settings, select the v2
recipe under **Replay a custom destination recipe**, explicitly preview and
replace it. All steps replay; undo the displayed redo count to recover the saved
cursor. Keep a separate record of that count and import settings. The ordinary
inventory/custom recipe download elsewhere contains only active steps.

## Failed saves and unavailable storage

A quota failure leaves the previous saved copy and open workbench intact. Keep
this tab open and download backups; free device space or clear the old saved
copy only after securing those backups. Permission/private-mode failures can
also prevent saving. Origin usage is an estimate covering all data at this
origin; it is not a guarantee or reserved capacity. Browser eviction, clearing
site data, or changing browser/profile/origin can remove access to the copy.
There is no cloud recovery or automatic persistence permission request.

Operations use one origin-wide Web Lock from validation through the database
transaction. Other tabs queue behind it, including explicit deletion. Browsers
without Web Locks fail before opening the database. A tab's inspected copy is
an in-memory snapshot; another tab may subsequently replace the saved record.
Inspect again to obtain the latest record.

## Corrupt or unsupported copies

Inspection never deletes or silently migrates unreadable/unsupported data and
never replaces the open workbench with it. **Prepare unreadable copy backup**
provides unvalidated JSON metadata and, if available within the 20 MiB bound,
separate original bytes. These are recovery artifacts, not validated recipes;
do not assume they can replay. Download them before clearing site storage.
If no original is recoverable, use your previously downloaded source/recipe.

**Delete saved session** requires its own checked confirmation. It removes the
stored record only; open rows and downloaded files remain. Uncheck saving
consent if you want to prevent another deliberate save. Nothing autosaves.

## Worker stopped or processing stuck

For slow work, choose **Cancel processing** first. Cancellation is cooperative;
it does not cancel a saved-session transaction. If it remains stuck, use
**Restart local processing**, read the loss boundary, check **I understand
restarting clears the open workbench and unsaved repairs**, then choose
**Restart processing**. The restart control waits for an active saved-session
operation to finish. A source/revision change or worker failure clears restart
consent, so a previous confirmation cannot clear newer work.

A startup failure, worker exception, unreadable worker reply or failed message
send focuses a processing error and disables unavailable commands. Active-source
previews and download links are removed. Preparing a diagnostic report remains
available, with only the bounded `WORKER` error code, never the exception message.

Restart terminates the old worker, detaches its handlers and creates a fresh
workbench without reloading the page. Late replies from the old instance cannot
install rows or history. **The open source and unsaved undo/redo history are
cleared.** Restart neither saves nor reads, rewrites or deletes the device copy;
it does not change already downloaded files.

Choose **Inspect saved session**, explicitly confirm replacement and **Reopen
saved session** to restore the last saved original, destination, full history and
cursor. Without a saved copy, select the original CSV again, confirm its import
settings, then preview and replay the recipe you previously downloaded. Repairs
since the last save/recipe backup cannot be reconstructed. Nothing autosaves.

A new worker may need to retrieve the app's static script. If those assets are
unavailable offline, restart shows the same recoverable error; reconnect and
confirm another restart. The CSV stays local. V1 has no service worker and does
not promise an offline app reload or offline script retrieval.

## Verification and limits

Real Chromium/WebKit browser tests cover no database at startup, consent gates,
byte-for-byte downloaded source, full history download, reload/reopen with redo,
exact strings, error focus, deletion, quota failure retaining the previous copy,
corruption retention and original-byte recovery. Existing worker tests cover
cancelled, stale and atomic restore; two-tab storage tests cover queued save and
clear. Automated axe and desktop/360px checks passed. Worker recovery tests cover
confirmed stuck-work restart, detached obsolete callbacks, real worker exceptions,
startup/message/send failures, offline script failure/retry, exact saved original,
recipe and cursor preservation, and fresh imports without storage writes. No local
Firefox or manual assistive-technology claim. The [performance guide](PERFORMANCE.md)
records scoped 100k×20/100-step samples and incomplete WebKit memory attribution;
these are lab measurements, not a low-memory-device guarantee.

## Contributor storage contract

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

PREPARE_SESSION requires the current session/revision and an inventory mapping;
custom destinations use their committed mapping instead. It returns original Blob,
name/options, source-bound full v2 recipe and cursor, without writing storage.
The original is a Blob transfer, not a second parsed dataset for React state.
RESTORE_SESSION requires explicit replaceCurrent and the current identity/revision,
or revision zero in an empty worker. It reparses/validates full redo then reuses
that source for active validation, publishing one atomic replacement with a new
revision and at most 50 original rows. Invalid/cancelled/superseded restores leave
the prior source/history/revision intact. Inventory snapshots restore through the
same destination-command path as other embedded schemas. These commands are now connected to the controls above. Offline operation requires loading the app first; there is no offline navigation cache or service worker.

## Importing a replacement source

Choosing another CSV or the sample does not replace the open source by itself.
After confirming its delimiter/header settings, grant the separate import replacement
consent. Save or download backups first. The new source is installed only when its
parse succeeds; a failed or cancelled import keeps the open original, repairs and
undo/redo history. Commands invalidate prepared download links, so prepare them
again if needed. Source/settings/selected-file changes require fresh consent.

A successful import replaces open mapping and history but never reads, overwrites
or deletes the saved copy. Inspect/reopen the saved copy separately to recover its
original and complete history, including redo. Files already downloaded are unaffected.
