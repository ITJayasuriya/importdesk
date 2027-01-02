# Release handoff — 31 December 2026

Local product `b98485be50721a130b56ba021131ea2736bc7c5e` is verified; v1 is not released.
The deadline remains5January2027, with six calendar days including today and the
deadline. Production/integration and realOS/device acceptance remain critical.

## Delivered and reviewed

The interrupted30December run delivered late headerless columns without padding
original records (`a54145f`), source/revision-bound replacement consent and cohesive
source settings (`e8fd57d`), plus focused-label clearance and atomic recipe-preview
focus (`50b9340`). All three commits already existed; they were preserved and are
not counted as new31December commits.

31December adds duplicate-member/choice and export-receipt focus before interactive
publication, plus readable mobile table headings (`b98485b`). Six focus regressions
failed the old code; two mobile regressions measured nine visual lines for “Source
line”. Corrected behavior passes in both installed engines. Shared canonical
components and one header rule resolve the findings without new state, controllers,
dependencies or domain changes. See [self-review](review-2026-12-31.md); no
independent approval was fabricated.

## Exact verification

- `npm run check`: type, lint and formatting pass.
- `npm test`:150unit/worker tests across33files pass.
- `npm run build`: pass;154.72kBgzip main/515.79kBraw,149.76kBraw worker. The existing
  advisory for the main chunk over500kB remains; the250KiBgzip initial budget passes.
- `npm run test:e2e:local`:104Chromium/WebKit cases pass54.9s. Local Firefox was not
  run; required Linuxall3enginesCI remains unverified for this head.
- `npm run test:production -- --project=chromium --project=webkit`: both built-policy
  cases pass8.6s, including worker, source replacement, safeCSV, explicit storage,
  reload/reopen/restart and deliberate blocked requests/scripts/workers. These
  emulate shipped Pages headers locally, not deployed enforcement.
- Focus probes:24cases across three repetitions pass9.8s. Mobile targeted cases
  pass1.9s; final affected duplicate journeys pass3.4s. Actual corrected WebKit
  desktop/320px/360px screenshots inspected; retain/exclude action stays reachable.

Final tests used50b9340build markers with the exact patch subsequently committed
asb98485b. No program change followed. Final rebuild stamps the committed revision;
this documentation handoff changes no program source. The29December clean-checkout
result remains separately identified; it was not rerun or relabeled as this revision.

## Evidence recovered and limits

Both30December100k×20UI raw records identify exacte8fd57d and no dirty program files.
All99999accepted rows/cells and one rejected20-cell original are exact; downloaded
recipe replay yields byte-identical safeCSV. Source replacement consent is exercised.
These are wall times with automation overhead, not new31December measurements.
The domain,worker and storage tree matchesb98485b. See [performance](PERFORMANCE.md)
for30December raw samples and separately measured29December100k×100history/RSS.
Peak sampled RSS around2GiB on a16GiBMac does not establish low-memory-device support.

Read-only live evidence30/31December remainsaa5fa66729fb at
[the existing demo](https://isuru-importdesk.pages.dev/). The31December09:53:45Z
Chromium record verifies five synthetic rows,two000123IDs,ambiguous date,zero errors
and storage writes,4same-originGETs/no bodies and no360pxoverflow. CSP is absent;
the demo is25days behind its6Decemberdeployment. No deployment was attempted.
The31December live screenshots were removed by Playwright cleanup before inspection;
no fresh live visual pass is claimed.

Native Safari changed under automation during task-tab setup. Stopped before
navigating localhost, left the user-adopted tab intact and changed no preferences.
The30December200%/300%observations remain dated; the final focused-label check and
native horizontal-keyboard scrolling remain open. No VoiceOver/NVDA,physical mobile,
actualOS high-contrast,400%zoom,human pilot or unassisted newcomer result is claimed.

## Next authorized work and blockers

1. Resolve prior automatic approval rejections for the exact feature-branch push
   and existing Cloudflare destination. Do not retry via another mutation route.
   The full implementation diff is on `feat/schema-driven-validation`; there is
   currently no integration PR. No force push,admin override or weakened rules.
2. Obtain required current-head LinuxCI, review the exact tested head and normally
   merge a necessary PR. Then deploy checkedmain once and verify actual revision,
   CSP,fixture repair,downloaded-recipe replay and saved-session recovery.
3. Complete remaining realOS/device/AT evaluations and the weekly whole-project
   audit by2January or earlier for final release. Fix actual findings.
4. Tag stablev1 only after implementation acceptance gates pass; disclose missing
   independent pilot evidence. The deadline does not waive gates.

PR43 exact5953594/CI52769463873 and PR42e9e699b/CI51984697749 remain green but
unreviewed for necessity/compatibility. PR43 package/install-hook inspection remains
blocked by prior registry metadata authorization rejection. PR29headc8bd243 is
unchanged; its current workflow request and PR40/28/1 metadata requests failed in
transit. Search confirms six open dependency PRs/issues4–9. No previously reviewed
necessary implementation PR awaits merge. No registry/remote mutation,no new
scheduler,no quota workaround or completed-delivery-day claim.
