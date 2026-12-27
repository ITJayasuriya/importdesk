# Accessibility evidence and remaining evaluation

WCAG 2.2 AA is the evaluation target, not a certification. The workbench uses native
labeled forms, semantic paginated tables, column/row headers, visible focus, text
statuses, exact values in bidi isolation and scroll regions that can receive focus.
Source and before/after tables are bounded to 50 rows; the complete dataset is not
announced. Errors focus a labeled message and successful worker operations announce
one bounded summary. Original values remain available after repair.

Automated evidence is in [testing.md](testing.md) and dated review files. Local
Chromium/WebKit journeys exercise keyboard activation/focus, parameter invalidation,
error recovery, issue/duplicate paging, recipe replacement/history, storage failures,
offline operation after load, axe and360px overflow.26 December held-lock regression
also verifies that worker cancellation is absent during noncancellable storage work.
Actual desktop/360px WebKit session screenshots were inspected: readable wrapping,
native consent labels and controls, no document overflow. These observations cover
the named states, not every screen, zoom level or assistive technology combination.

27 December recovery adds native checked confirmation before clearing an open
workbench. Worker failures focus an alert, successful restarts focus source
settings, and active storage disables restart. Actual desktop/360px WebKit
stuck/fatal screenshots were inspected; keyboard and automated axe coverage are
recorded in the recovery tests. Manual AT/zoom/forced-colors checks remain open.

## Unverified release work

| Evaluation                   | Next reproducible check                                                                                                                   |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| VoiceOver/Safari             | Complete inventory fixture repair, undo, export and recipe replay; verify table/inspector reading order and status verbosity              |
| NVDA/Firefox                 | Repeat the same journey on supported Windows equipment; record exact versions and findings                                                |
| Keyboard-only manual journey | Navigate import→mapping→issues→repair→history→export and session error recovery without pointer input; check focus after each replacement |
| 200%/400% zoom               | Check reflow, source-table horizontal containment, long schema labels and no hidden action/error at each supported viewport               |
| Forced colors/contrast       | Evaluate actual tokens, disabled controls, focus, flags, table boundaries and selected options in an OS high-contrast mode                |
| Reduced motion               | Inspect focus/scroll and button states with the OS preference; no motion-dependent information                                            |
| Touch/text resizing          | Check native controls, consent targets and long filenames on a real mobile browser with larger system text                                |

No manual AT result or pilot observation has been collected. Local Firefox's known
startup problem is not a browser pass; current-head Linux all-engine CI is still
required. Record any actual finding with severity, affected journey, browser/AT,
reproduction and remediation before a release claim. Axe success alone cannot close
these tasks. See [STATUS.md](STATUS.md) for outstanding integration/release gates.
