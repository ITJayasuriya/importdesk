# Verification

29 December frozen product `1faef25`: a fresh dependency/source checkout passes
checks, all 146 units, build, 86 Chromium/WebKit cases and two built-policy cases.
Actual 100k-row inventory UI repair/export/downloaded-recipe replay and combined
100k-row/100-step history also pass both engines. See
[clean-checkout evidence](contributor-verification-2026-12-29.md) and
[performance methods/raw samples](PERFORMANCE.md). Invalidated setup and WebKit
contention attempts remain disclosed. No current-head Linux/Firefox, manual
AT/device, field metric or production-header pass is implied.

Run `npm ci`, `npm run check`, `npm test`, `npm run build`. Install browsers with `npx playwright install`. On this Mac run `npm run test:e2e:local` (Chromium/WebKit); Linux CI runs `npm run test:e2e` including Firefox. Local Firefox's known startup failure is not a product pass.

The domain/worker tests cover string preservation, BOM, physical lines versus logical row IDs, empty/missing values, malformed CSV, fatal UTF-8, every input limit, 100k-row acceptance, cooperative cancellation, stale reply identity, page isolation and failed replacement recovery. The 100k unit case is not a browser performance benchmark.

Browser tests cover explicit settings confirmation, keyboard activation, sample values, 50-row pagination, failure focus/recovery, offline sample import, no external requests in the observed sample journey, no localStorage/IndexedDB writes, axe on desktop/mobile and mobile document overflow. Screenshots are generated under ignored `test-results/`. On macOS WebKit, Option-Tab includes buttons in native keyboard navigation. This is accounted for in the test without changing application tab order.

Not yet verified: VoiceOver/NVDA, manual zoom/forced colors and current local-head Linux CI. Persistence/recovery journeys now have automated browser coverage. See PERFORMANCE.md for the opt-in real-worker envelope harness and dated measurement/memory scope. No field performance or pilot success claims. See [the accessibility evaluation plan](accessibility.md).

Day 2 mapping tests add positional ambiguity, invalid/reused mapping rejection, missing/whitespace rule codes, complete row/issue counts with bounded examples, unchanged source values and cancelled/replaced validation. Local browser suite now has 10 cases across Chromium/WebKit. Mapping checks also run offline, clear results on edits and retain identifiers/dates. Required Linux CI includes all three engines. See inventory-mapping.md and review-2026-11-26.md.

Day 3 adds pure fill, sparse absent-field preservation, deterministic preview, original immutability, replacement byte limits and cancelled/stale preview/application coverage. The local suite has 12 cases across Chromium/WebKit, including offline keyboard fill, preview invalidation, post-apply focus, no console errors and unchanged source values. See missing-value-repair.md and review-2026-11-27.md. Linux CI must run all three engines.

1 December: 44 domain/worker units passed. Export UI at e4471a9 passed check/build, 18 existing local browser cases and four affected Chromium/WebKit export cases. Actual download files roundtrip through Papa Parse; tests check raw IDs, signed integers, quoting, row counts, rejected originals/reasons, formula protection, explicit consent and URL revocation. New screenshots inspected desktop/360px, axe and keyboard receipt focus pass. See export-review.md. Linux CI/Firefox remains unrun for this branch; no merged/deployed export claim.

Duplicate contract continuation: 49 domain/worker cases and all 24 local Chromium/WebKit cases passed. New coverage exercises the complete duplicate-member page contract and real worker replies beyond the 50-issue-example cap. No UI change, retained-row resolution, local Firefox, Linux CI or browser-scale timing claim. See duplicate-review.md and review-2026-12-01.md.

4 December recipe controls:59units/check/build pass. Full34Chromium/WebKit cases pass; final4affected recipe cases pass again after reset/apply focus correction. Actual downloaded JSON is reopened in a fresh sample session offline, consent/preview/apply preserves originals, and an empty recipe restores original validation counts. Tests verify mapping mismatch prevents application, file/command invalidation, revoked old download URLs, oversize error focus and unsupported versions. Desktop/360px screenshots (including horizontally scrollable exact-cell table/apply) actually inspected; axe and keyboard pass. Main77.71kBgzip/worker128.58kBraw. Earlier recipe worker test covers3steps/101source rows=1accepted+100preserved exclusions and bounded50examples. This is correctness evidence, not measured100k×20performance. LinuxFirefoxCI/assistive technology/persistence remain pending.

4December history continuation:62unit cases/check/build pass;36Chromium/WebKit cases passed, then6affected recipe/history cases after final fixes. History tests exercise real offline worker undo/redo, active-prefix JSON download, recipe branch consent, keyboard focus, preserved originals, axe and360px overflow. Unit tests cover cancelled history moves/new branches, supersession, stale revisions, source replacement, duplicate exclusions and active-prefix export counts. LinuxFirefoxCI remains pending remote integration.

## Explicit string transforms — 4 December continuation

65 unit/worker cases pass. Canonical tests cover absent versus empty cells,
case-sensitive ordered mapping, trim, stable-row edits, immutable originals,
UTF-8 limits, closed JSON, mapping/source/row scope, recipe roundtrip and
undo/redo/export revalidation. Existing cancellation/supersession tests remain.
The extended real-worker recipe browser test replays six operations over101rows,
retains1/reports100 exclusions, caps preview at50 and preserves original cells.
Full local run passed34/36; both new browser assertions initially expected invalid
quantity `0009` to be accepted. Inventory validation correctly rejected it. After
changing the fixture to`9`, both affected Chromium/WebKit cases passed. No local
Firefox/LinuxCI, new UI screenshot or measured performance claim.

9 December: compatible tooling security fix passed75units/check/build and44localChromiumWebKit journeys. See review-2026-12-09.md for dependency review and PERFORMANCE.md for sequential, opt-in10k/100k real-worker measurements. LocalFirefox remains unrun.

15 December custom operator integration:112units/check/build and full52local
Chromium/WebKit cases pass. The new destination-replay browser journey additionally
uses the documented parts.csv/parts-recipe.json fixtures, verifies3=2accepted+1rejected,
exact ID/decimal CSV strings, explicit replacement, optional null mapping, canonical
rules, undo/redo, issue browsing, download/receipt active recipe equality, malformed
JSON recovery and saved recipe replay. Final2affected cases pass after extending the
fixture assertions. Actual desktop/360pxWebKit screenshots inspected. Keyboard focus,
offline, axe, no payload requests/storage writes pass. An initial inventory filename
regression was corrected without weakening the existing assertion. See dated review
for limits: no localFirefox/manualAT/new100kUIperformance or externalpilot claim.

## Maximum saved history — 24 December

Run `npm run test:e2e:local -- tests/session-history-limit.spec.ts` for the
100-step functional boundary in Chromium/WebKit. It explicitly saves, rejects
101-step and corrupt-final-redo replacements, reloads, restores cursor99, then
exports/redo/exports/undo/exports through a real worker. CSVs are reparsed and
compared cell-for-cell, including identifiers, UTF-8, embedded quotes and newlines.
Original bytes remain unchanged. Finally a consented branch authors a new100th
step and rejects101st. Payload-bearing requests fail the test.

This small two-row fixture complements the100k×20 single-step benchmark. Neither
proves the combined maximum row/history envelope or peak memory. Full62local
browser cases passed before the source-binding review correction; six affected
real-worker cases passed after it.124units/check/build passed on the corrected
product. Linux Firefox/current-head CI remain outstanding.

## Custom duplicate operator — 25 December

`npm run check`,125units and build pass. All66local Chromium/WebKit cases
pass, then the2affected custom-duplicate cases pass with additional rejected
report assertions. `tests/destination-duplicates.spec.ts` covers55members across
two pages, mapped-unique-field controls, parameter invalidation, keyboard/focus,
axe/360px containment, explicit undo/branch consent, device save/reload offline,
exact accepted/rejected cells and downloaded targeted recipe replay. Source IDs
and lexical decimal strings remain intact. See review-2026-12-25.md for review
findings and limits. Current-head Linux Firefox/CI, manual AT, combined100k×100
history scale, peak memory and clean-checkout/release gates remain outstanding.

## 26 December clean contributor verification

Final product 224db9d passes a fresh locked install, check,129 units, production
build,66 regular Chromium/WebKit cases and2built-policy journeys from an independent
detached checkout. See [the exact commands and limitations](contributor-verification-2026-12-26.md).
New parser regressions cover all three delimiters over1001quoted multiline records and
malformed quotes/whitespace; the storage UI test holds the origin lock to verify
worker cancellation does not pretend to cancel a queued saved-session transaction.
Production CSP tests verify allowed worker/export/storage behavior plus blocked
payload connections, inline scripts and blob workers. No current-head remote CI,
localFirefox or manual AT result is claimed. Combined-scale evidence is separate in
[PERFORMANCE.md](PERFORMANCE.md), including incomplete WebKit memory attribution.

## 27 December worker recovery

`tests/worker-recovery.spec.ts` wraps the real module worker only in browser test
setup. Four journeys per engine cover stuck/CANCEL/explicit restart, late old
callbacks, real uncaught worker exceptions, startup/messageerror/send failures,
missing offline worker assets and reconnect/retry. A saved original, full recipe
and cursor are compared exactly before/after crash/restart/reopen; redo still works.
Fresh import/restart creates no IndexedDB or localStorage data. The storage UI
regression holds a WebLock and checks restart is disabled until save completes.
The built-policy journey also restarts/reopens without reload under the shipped
CSP. These are local checks, not proof of deployed headers or remote Firefox CI.

## 28 December keyboard, reflow and contrast

`tests/accessibility.spec.ts` covers long filenames/schema labels at320px,200% root
text plus WCAG spacing, native table scrolling, source/duplicate final-page focus
and forced-color/reduced-motion media states. `tests/keyboard-workbench.spec.ts`
uses real sequential Tab/Option+Tab and native keys through the documented inventory
repair, issue review, duplicate choice, undo/redo, safe export, downloaded recipe
and fresh-source replay. Only the OS file chooser uses its file API. Actual CSVs
match byte-for-byte and source IDs/date/zero IDB remain. A second case verifies every
state-derived navigation target, custom activation and clearing through restart.

macOS WebKit uses Option+Tab for all controls; other engines/platforms use Tab.
Native select type-ahead chooses dates; a100ms held arrow scrolls the bounded table.
These tests do not verify OS400%zoom, high-contrast rendering, AT or real mobile
text settings. See the dated review and accessibility report for honest limits.
