# Local diagnostic download

Under **Local diagnostics**, choose **Prepare diagnostic report**. Inspect the
exact JSON on screen, then choose **Download diagnostic JSON** if you want to keep
or share it. The application sends nothing. Preparing/downloading does not open
IndexedDB, inspect saved sessions, alter repairs or create localStorage entries.
The report also works offline after the application has loaded.

Version 1 reports only:

- The application name and hexadecimal build revision, or `unknown`.
- Destination schema, recipe, saved-session and diagnostic format versions.
- Configured input, cell, schema, recipe, history and page bounds.
- Presence of Worker, IndexedDB, Web Locks and a secure context. These flags do
  **not** prove a storage operation will succeed or that quota is available.
- Current worker processing error code: `NONE`, `LIMIT`, `UTF8`, `CSV`, `EMPTY`,
  `CANCELLED`, `REQUEST` or `WORKER`. `REQUEST` covers other validation/operation
  errors; `WORKER` reports an unavailable worker, including startup, exception, reply-deserialization and send failures. Starting another worker
  command clears the code to `NONE`. Storage-panel errors are not included.

No filenames, source headers/cells/counts, field labels, rules, recipes, digests,
request/session IDs, paths, error messages/stack traces, timestamps, user-agent
strings or storage contents are included. This report is not a session backup.
Download original/recipe backups separately through the explicit save controls.
Do not attach real CSVs or saved-session backups to public bug reports.

The JSON is assembled by explicit field projection in `src/domain/diagnostics.ts`.
There is no serialization of the workbench, worker replies or Error objects.
Revision/error-code allowlists prevent unexpected strings from entering reports.
Preparing a fresh report revokes its old Blob URL; a changed processing error code
clears the prepared report, requiring another explicit preparation.

`src/domain/diagnostics.test.ts`, the worker error-code regression and
`tests/diagnostics.spec.ts` verify exact keys/limits, privacy sentinels, malformed
runtime code/revision rejection, offline keyboard preparation/download, preview
equality, Blob cleanup, preserved source and no payloads or storage entries.
`production/security.spec.ts` also checks the download under built Pages headers.
