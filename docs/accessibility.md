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

## 28 December local accessibility hardening

Resolved long filename/label overflow without truncating raw data, and restored
heading focus after accepted source/duplicate pages, including the final page.
Saved-session restore retains its own focus target. Interactive control boundaries
now have4.76:1 contrast against white/4.31:1 against their tinted fill. Forced-color
CSS uses system focus/disabled colors without suppressing native adjustment.

`tests/accessibility.spec.ts` exercises320px reflow,200% root font plus1.5line
height/.12emletter/.16emword spacing/2emparagraph spacing, native horizontal table
scrolling and forced-color/reduced-motion media preferences. macOS WebKit uses
Option+Tab to traverse all controls and links; a100ms arrow hold scrolls its table.
Actual WebKit320px/enlarged-text and desktop/360px media-emulation screenshots were
inspected. This does not verify actual browser400% zoom, OS high contrast, physical
mobile settings or AT reading order. The unverified release table above still applies.
See [the dated review](review-2026-12-28.md) for findings and limitations.

Native “Workbench sections” links now jump to and focus mounted headings. A footer
link returns to the navigation. Link targets update after inventory validation,
custom activation, source replacement and worker restart; no stale hidden targets,
keyboard shortcut interception or fixed overlay. Tests perform the complete sample
repair/export/undo/redo/downloaded-recipe replay with sequential Tab/Option+Tab,
Enter, Space and select type-ahead, using only the file API for the OS recipe chooser.
Safe CSV before/after replay matches byte-for-byte with immutable originals and no
saved database. Actual desktop/360px WebKit navigation screenshots inspected.
This closes automated sequential-keyboard coverage, while human keyboard feedback,
AT reading order and real OS/device evaluation remain unverified.
