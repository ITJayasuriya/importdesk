# Release readiness — 29 December 2026

The local inventory/custom-destination workbench has automated repair, history,
recipe, recovery, export and bounded-scale evidence. V1 is **not released**.
Seven calendar days remain until the unchanged 5 January 2027 deadline.

| Gate                  | Current evidence and next action                                                                                                                                                                      |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Data preservation     | 146 units, the complete local browser suite, and actual 100k-row UI export/recipe replay preserve every accepted cell and rejected original                                                           |
| Combined envelope     | Frozen `1faef25`: 100k rows × 20 columns × 100 saved steps, exact round trips, undo/redo and cancelled restore pass in Chromium/WebKit                                                                |
| Responsiveness/memory | The earlier 221 ms task remains documented; final Chromium observes no tasks ≥50 ms. Sampled RSS reaches 1.84/2.08 GiB. Smaller-device and worst-case 50-column/large-cell results remain unavailable |
| Contributor setup     | Fresh install, checks, 146 units, build, 86 local browser cases and two built-policy journeys pass; warm-cache/development-Mac limits are disclosed                                                   |
| Accessibility         | Sequential keyboard, focus, reflow, media emulation and axe coverage pass. Real VoiceOver/Safari, NVDA/Firefox, OS zoom/high contrast and physical mobile text resizing remain unverified             |
| Protected integration | No integration PR/current-head Linux CI covers local work. Prior automatic approval rejection of the exact feature push needs owner resolution; no alternate mutation route or protection bypass      |
| Production            | Live `aa5fa66729fb` lacks CSP and is 23 days behind local work. After integration, deploy checked main once and verify actual headers, revision, repair, recipe and saved-session journeys            |
| Human feedback        | No independent pilot or unassisted newcomer result exists. Automated inventory/parts guides do not establish the human pilot target                                                                   |
| Stable release        | Final release audit, required current-head CI, deployed verification and stable tag remain open. Changelog/rollback/storage compatibility are documented                                              |

Critical path: integration authorization → current-head Linux CI/review/protected
merge → one checked deployment → live header/workflow verification → remaining
real OS/device/AT evaluation and final release audit. Continue independent
acceptance work while authorization is unresolved; do not promise completion
despite open gates. The next weekly whole-project audit is due by 2 January,
or sooner during final release review.

The unchanged demo and missing current-head CI represent material lost integration
and feedback time since the 6 December deployment. Today's implementation does
not erase that delay. No mandatory feature was silently dropped, external feedback
invented, or failed/invalidated invocation counted as a delivery day. If gates
remain open on 5 January, report them rather than tagging an incomplete v1.

See [review](review-2026-12-29.md), [performance](PERFORMANCE.md),
[fresh-checkout evidence](contributor-verification-2026-12-29.md) and
[operations](OPERATIONS.md) for provenance and limits.
