# Changelog

## Unreleased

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

The latest verified live revision is recorded in
[OPERATIONS.md](docs/OPERATIONS.md). No stable version/tag, human pilot result,
current-head Linux CI or manual accessibility pass is implied by this changelog.
