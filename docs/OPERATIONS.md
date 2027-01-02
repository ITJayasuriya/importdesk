# Operations

Live development URL: https://isuru-importdesk.pages.dev

2 January2027:local product `f0a5e40` passes168units/check/build,114localbrowser
journeys and2built-policy journeys;weekly audit fixes recipe/redo replacement and
worker validation silence. See [weekly review](review-2027-01-02.md). Live read-only
09:55:53Z remains `aa5fa66729fb`,CSP absent,27days since6Decemberdeployment.
No new deployment/remote mutation. Prior publication/deployment automatic approval
rejection remains unresolved; no alternate route attempted. Required current-head
LinuxCI/protectedintegration/checkedmaindeployment/livechecks and manualreleasegates
remain open. Older dated records follow.

1 January 2027 local product `ed24827` fixes strict JSON byte preservation and
mapping of unnamed extra columns without changing recipe/storage identity.
Check, 164 unit tests, 110 local browser journeys and two built-policy journeys pass;
exact 100k-row × 20-column operator/replay samples pass in both engines. See the
[current release handoff](release-handoff-2027-01-01.md). The live read-only check
at 09:59:53Z still shows `aa5fa66729fb`, with exact sample data, no payload requests
or storage writes, but no CSP and 26 days since the 6 December deployment.
Screenshots were inspected. Prior automatic approval rejections remain unresolved;
owner resolution for the exact destinations was requested asynchronously. No push,
deployment or alternate mutation route. Required Linux CI, protected integration,
checked-main deployment and actual live privacy/repair/replay/session checks remain
open. Older entries below retain their original dates and limits.

31 December handoff (local product `b98485b`, not deployed): check,150units,104local
Chromium/WebKit journeys and2built-policy journeys pass. Fresh read-only live
Chromium09:53:45Z confirms `aa5fa66729fb`,5synthetic rows/two exact000123IDs/date
preserved,4same-originGETs/no bodies,0storage/errors/no360pxoverflow. CSP is absent;
25days since6Decemberdeployment. Raw record: `evidence/live-2026-12-31.json`.
Prior automatic approval blocks remain unresolved; do not retry by an alternate
mutation route. Current-head LinuxCI/protected integration and checked deployment
are still required. See [release handoff](release-handoff-2026-12-31.md).

29 December read-only Chromium verification: live `aa5fa66729fb` imports the
five-row synthetic sample, preserving both `000123` IDs and the ambiguous date.
Four same-origin GETs without bodies, no page errors/storage writes or 360px
document overflow. Actual desktop/mobile screenshots inspected. The response has
no CSP; no deployment was attempted. Local frozen `1faef25` passes clean-checkout,
built-policy and 100k UI/history acceptance, including isolated WebKit helpers.
Prior automatic approval rejection blocks feature push/Cloudflare mutation until
owner resolution. Current-head Linux CI, protected integration, one checked-main
deployment and actual live policy/journey checks remain required.
See [release readiness](release-readiness-2026-12-29.md). Older records are historical.

Current live verification26December2026: aa5fa66729fb (last deployment6December),
sample5rows/exact IDs/date intact, no payload requests or storage writes. The live
response has no CSP. New custom destination/persistence/operator work and the
26December privacy/parser/cancellation hardening are local, not deployed. PR38 was
merged externally25December as687dd2b with main CI51730235948success, but excludes
newer local commits. No open implementation PR currently covers them. Prior
automatic approval review still blocks the exact branch push/Cloudflare destination;
do not retry via another route. Integrate through a reviewed current-head PR/required
CI, then deploy checked main once and verify actual headers/revision/sample/replay.
Parser security PR41 subsequently merged normally26December as
`a7b52af5d19452fbfb98efa7ec2b8ce39a1df3fb` after exact-head required CI passed
(95units/66Linux browser cases). Main CI51984402044 completed successfully,
verified27December. Its dependency maps/lockfile match the newer tested local branch; this
merge does not integrate that branch's newer features or deploy the demo.
Local27December work adds confirmed mapped-schema activation and an explicit
[data-free diagnostic download](diagnostics.md). Neither is deployed. Reports
contain no file payload/error messages and never send automatically.
See STATUS.md and review-2026-12-26.md. The dated records below are historical.

Build with npm run build. Deploy the checked revision using npm run deploy -- --project-name isuru-importdesk --branch main. Wrangler uses the owner-approved limited Pages OAuth sign-in in the Mac keychain. This local sign-in is not available to GitHub-hosted CI. No cloud token is committed.

Cloudflare account: 88caf19a7dd4ee5d8d2fbfeb8906f86b.

The public page now implements bounded private CSV import and paginated source preview. The repair/export alpha is not yet complete. Latest checked deployment: c65a84733c16 on 25 November 2026, https://c26bcedc.isuru-importdesk.pages.dev. The footer shows the build revision. PR #13 and post-merge main CI passed; live sample/revision/mobile layout verified. Rollback candidate is the previously checked setup build 8cbc32d (no browser storage migration exists yet). Read docs/STATUS.md before continuing.

26 November 2026: PR #14 merged as 07cf1b07e8239876aa4ce4496b5f946506636c21 after required Linux CI; main CI also passed. Main build deployed once to https://cd46d006.isuru-importdesk.pages.dev, aliased at https://isuru-importdesk.pages.dev. Live Chromium verified that revision, offline sample mapping/presence validation, unchanged IDs/date, 360px layout, zero errors and four same-origin GET requests with no payload. No persistence migration. Rollback candidate: day-1 checked c65a847. Mapping and presence checks are live; repair/export alpha remains unfinished.

27 November 2026: PR #15 merged df2599d7d100d62d2fb3eafcf616d038d621e7d6 after required Linux CI46031380099 passed (26 units/18 browser cases). Main rebuilt and deployed once to https://a34ce99b.isuru-importdesk.pages.dev. Live alias revision/repair verified offline; original IDs/date intact,360px screenshots inspected,no errors,4same-origin GETs/no bodies,no persistence. Missing-value fill is available; full validation/export alpha remains unfinished. Rollback candidate: checked day-2 07cf1b0. No storage migration.

28 November 2026: PR16 merged aeadad60c567 after required Linux CI46132107529 (32 units/21 browsers). Deployed ONCE https://9f9878cf.isuru-importdesk.pages.dev; live alias revision verified with offline strict date/integer/unique-ID validation and label repair, originals preserved, desktop/360px screenshots, zero errors and only four same-origin GETs/no bodies/no persistence. Rollback candidate: checked df2599d. No storage migration. Explicit date repair, duplicate resolution and safe export remain unfinished.

4 December2026: Owner explicitly confirmed branch integration authorization.
PR19 merged5ca54a6 after exact-head Linuxquality47372453266passed65units and54browser
cases across all3engines. Rebuilt main and deployed ONCE to
https://b219568a.isuru-importdesk.pages.dev; alias https://isuru-importdesk.pages.dev
verified5ca54a6a9eae and5live Chromium journeys (repair/export/recipe/history),
offline/keyboard/axe,desktop/mobile screenshots and four same-originGETs/no bodies,
no page errors/no storage writes. Only operational checkpoint was dirty at deployment;
product tree matched reviewed head. Inventory alpha is live; fullv1is incomplete.
Rollback candidate: checked aeadad60c567. No persistence/storage migration exists.

5 December 2026 recovery: mapped-trim PR23 normally merged0408e76 after exact-head
quality47507207470; main47549943312 green. Checked build deployed ONCE to
https://f2dd3adf.isuru-importdesk.pages.dev; live alias0408e764fa34 verified with
4Chromium trim/duplicate/history journeys, desktop/mobile screenshots, sample
strings/privacy/storage checks. Rollback: checked5ca54a6. No storage migration.
Security-only PR22 mergedd4b9d2e after refreshed-head quality47550026216; no
second deployment. Fullv1 remains incomplete; see STATUS.md for remaining gates.

6 December 2026 recovery: exact-value mapping PR26 normally merged aa5fa66
following exact-head quality47653580838 (68units/60browsers/all3engines).
Merged main check/68units/build/40local Chromium-WebKit passed. Deployed ONCE
https://511871c9.isuru-importdesk.pages.dev; live alias aa5fa66729fb verified with
5Chromium value-map/trim/history/duplicate journeys and fresh sample privacy,
originals and desktop/mobile screenshots. Rollback: checked0408e76. No storage
migration. No additional deployment for evidence documentation. Fullv1 unfinished.

23 December2026 local session persistence (not deployed): database
`importdesk-sessions`, Dexie schema1, one `current` record. Stored snapshot1
uses bounded original Uint8Array bytes and MIME metadata for WebKit compatibility,
full destination recipe2 and active cursor. No database opens on startup. All
explicit save/load/clear operations serialize through one origin-wide WebLock.
Unsupported/corrupt data is retained for explicit recovery downloads; never clear
storage as a rollout/rollback step. The live aa5fa66 build does not read this
storage. Rolling back to it leaves saved data inaccessible but retained for a
subsequent compatible build. Newer schema versions fail closed, without silent
migration/deletion. See saved-sessions.md for backup and recovery instructions.
No new Cloudflare deployment, credential or hosted service was used.
