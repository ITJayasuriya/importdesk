# Changelog

## Unreleased

1 January 2027 local fixes reject malformed UTF-8 schema/recipe files before
preview, preserving exact valid Unicode and existing repairs. Unnamed columns in
ragged headered CSVs remain mappable across pages without changing physical headers,
recipe identities or stored original bytes. See the
[preservation review](docs/review-2027-01-01.md) for regressions and release limits.

The local implementation includes configurable destination validation, exact string
repairs, duplicate review, versioned recipe replay, undo/redo, opt-in saved sessions
and quota/corruption recovery. These newer features have not all reached the live
demo. This is not a v1 release announcement.

26 December hardening adds a restrictive production privacy policy with real built
worker/export/storage tests, correct worker-only cancellation visibility during a
queued storage operation, and the reviewed PapaParse 5.7.2 security patch. A combined
100k-row/100-step lab sample records exact round trips and scoped memory evidence.
See [STATUS.md](docs/STATUS.md), [PERFORMANCE.md](docs/PERFORMANCE.md) and the
[release audit](docs/review-2026-12-26.md) for tested revisions and remaining gates.

27 December recovery adds confirmed worker restart without a page reload,
fatal/startup/message/send failure handling and obsolete-instance rejection.
Saved original/recipe/cursor survive unchanged; unsaved work is explicitly cleared.
See [the recovery walkthrough](docs/saved-sessions.md#worker-stopped-or-processing-stuck)
for offline worker-script limitations and portable-file recovery.

The latest verified live revision is recorded in
[OPERATIONS.md](docs/OPERATIONS.md). No stable version/tag, human pilot result,
current-head Linux CI or manual accessibility pass is implied by this changelog.

28 December local accessibility fixes preserve keyboard focus after source and
duplicate pagination, wrap long exact filenames/schema labels, improve control
boundary contrast and respect system forced-color focus/disabled colors. Native
section links focus current workbench headings. A sequential keyboard inventory
repair, undo/redo, export and downloaded-recipe replay contract preserves exact
CSV output offline. OS zoom/high-contrast, AT, current-head Linux CI and deployment
remain release gates; see docs/review-2026-12-28.md.

29 December local hardening batches source JSON/UTF8 preparation while preserving
existing recipe/saved-session identity bytes. Cancellation stops abandoned batches
before WebCrypto. Actual100k-row UI repair, safe export and downloaded-recipe replay
pass in Chromium/WebKit; isolated WebKit RSS now includes reparented helpers.
See [measurements and limits](docs/PERFORMANCE.md) and the
[fresh-checkout evidence](docs/contributor-verification-2026-12-29.md).
No stable release or deployment is implied.

30 December local fixes expose late headerless columns to mapping without padding
original rows, and require fresh source-replacement consent. Failed/cancelled imports
preserve repairs/redo; a successful replacement leaves the saved copy intact.
See [review and headerless compatibility notes](docs/review-2026-12-30.md).

31 December local hardening commits duplicate-result/choice and export-receipt focus
before returning interactive controls, closing reproduced late-focus windows. Shared
table headers keep a readable minimum width on mobile without hiding exact values.
See [review and verification](docs/review-2026-12-31.md). These fixes are not deployed.
