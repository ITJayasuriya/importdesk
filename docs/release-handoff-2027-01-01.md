# Release handoff — 1 January 2027

Tested product: `ed24827f84f2a269a81d711818755f3087cb9b1e` on
`feat/schema-driven-validation`. V1 is not released. Five calendar days remain,
including today and the unchanged 5 January deadline.

## Delivered

- `fa16698`: malformed UTF-8 schema/recipe files fail before JSON validation or
  preview instead of silently changing labels and replacement values. Exact
  Unicode, a literal replacement character and UTF-8 BOM remain supported.
- `ed24827`: every original column in ragged headered CSVs stays mappable across
  pages, even beyond the physical header row. Existing extra-column labels now
  reach mapping, repair, duplicate, export and replay boundaries. Original headers,
  ragged cells, recipe identities and saved-session bytes remain compatible.

The [self-review](review-2027-01-01.md) records old-code failures, fixes and
structural decisions. No independent approval was fabricated. Both fixes use
existing controls and validation paths, with no new dependency, persistent format,
controller or cached dataset. Actual desktop/360px error and table screenshots
were inspected. The app and worker have 872 and 849 lines.

## Verification and provenance

- `npm run check`, 164 unit/worker tests across 34 files, and production build pass.
  The final rebuild stamps `ed24827`: main JS is 154.86 kB gzip / 516.17 kB raw;
  the worker is 149.87 kB raw. The existing 500 kB chunk advisory remains; initial
  gzip stays below the proposed 250 KiB budget.
- All 110 Chromium/WebKit local journeys pass in 58.7 s; both built-policy journeys
  pass in 8.1 s. Tests ran the program tree subsequently committed as `ed24827`
  with the preceding `fa16698` build marker. No program change followed.
- Exact `ed24827`, no dirty program files: the 100,000-row × 20-column operator
  journey (13,389,122 bytes) passes in Chromium (48.0 s) and WebKit (47.1 s),
  sequentially with no concurrent browser workload. All 99,999 accepted rows/cells
  and one rejected 20-cell original are exact. Downloaded-recipe replay yields
  byte-identical safe CSV, with 50 mounted source
  rows, no persistence, page error or external/payload request. Raw samples and
  methodology are in [PERFORMANCE.md](PERFORMANCE.md). These wall times include
  automation and do not measure RSS, long tasks or field performance.
- Fresh detached-checkout results are recorded in
  [contributor verification](contributor-verification-2027-01-01.md). The warm-cache
  Mac installation is distinct from an independent newcomer or cold machine.

Local Firefox was not run; current-head Linux all-engine CI remains required.
The built-policy suite emulates the shipped headers locally. It cannot establish
Cloudflare enforcement. Native Safari focused-label/horizontal-scroll follow-up,
VoiceOver/NVDA, 400% zoom, actual OS high contrast, physical mobile text resizing and
independent pilot/newcomer evidence remain unverified. Earlier dated Safari and
combined 100k-row × 100-step history/RSS observations retain their original revision/method.

## Publication and next work

The read-only live check at 2027-01-01T09:59:53.471Z still shows `aa5fa66729fb`:
five synthetic rows, two exact `000123` IDs, one ambiguous date, four same-origin
GETs without bodies, no page errors/storage writes or overflow at 360 px. Actual screenshots inspected;
raw record [saved here](evidence/live-2027-01-01.json). CSP is absent. The demo is
26 calendar days behind its 6 December deployment; this is material lost integration
and feedback time. No deployment or remote mutation occurred today.

Prior automatic approval review rejected feature-branch publication and Cloudflare
writes because branch/destination trust was not established. A concrete question
now requests owner resolution for this exact existing branch/repository and Pages
project. An unanswered question is not approval. No alternate mutation route,
force push, protection change or extra scheduler was attempted. Registry audit/
exact-version metadata approval is also unresolved; the cached offline install
does not constitute a new vulnerability audit.

After approval: reconcile current remote main/feature head, create or resume one
implementation PR, run required current-head Linux CI, resolve conflicts/findings,
normally merge the exact reviewed/tested head, then build and deploy checked main once.
Verify actual revision, CSP, fixture repair, downloaded-recipe replay and saved-session
recovery. Complete the 2 January weekly whole-project audit and remaining real
OS/device/AT evaluations; tag stable v1 only after acceptance gates pass. Do not
count a blocked release or this local hardening as a completed delivery guarantee.
