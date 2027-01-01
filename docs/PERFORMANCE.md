# Reproduce the worker envelope measurements

Latest exact-commit operator evidence is [1 January 2027](#1-january-2027-exact-commit-operator-verification).

Use Node24 and `npm ci`, then install Playwright browsers. Stop other local
ImportDesk servers and heavy jobs. Run:

```sh
npm run test:performance -- --project=chromium --project=webkit
```

Linux can additionally run `--project=firefox`. The regular test suite remains
`npm run test:e2e:local` on this Mac; local Firefox's documented startup issue
is not a passing browser result.

The benchmark runs sequentially, three fresh worker samples each at10,000×20
and100,000×20. Generated UTF-8 data is synthetic, unique string IDs retain leading
zeroes, dates are canonical, fourteen extra columns are preserved on import.
No fixture download, file payload request or browser persistence is needed.
Each Playwright result attaches worker-performance.json under performance-results.
Raw timings include worker startup and Vite module loading; this is a development
lab benchmark, not production preview or field Web Vitals. First samples may be
cold relative to later server/module caches; retain all samples.

Import timing ends at the bounded first50-row reply. Validation checks all rows;
20issue requests each scan the dataset. Cancellation is sent on first progress
of a replacement import and timed until acknowledgement. The last original page
must remain identical after cancellation. Main-thread long tasks are observed
only during worker processing, after fixture generation; engines without that API
record null. Absence of observed tasks does not establish responsiveness of every
UI interaction. Timings are measurements, not flaky CI speed gates.

Compare actual samples to proposed10k first-preview<2s, issue-query p95<150ms,
100k cancellation<500ms and processing main-thread task<=200ms. State failures
and hardware/environment openly. This harness does not measure peak memory,
manual AT, all transform/export workflows at scale, or source-digest allocation.
Those remain separate release gates;100k rows is an explicit cap, never an
unlimited-scale claim. Do not commit generated CSV files or private input data.

## 9 December measured result

Apple M1/16GiB, macOS 27.0.1 arm64, Node 24.21.0, Playwright 1.64.1 Chromium;
Vite 8.3.8 development server, sequential headless workers, no CPU throttling.
Production tree abedb3d. Three fresh workers per size; p95 uses nearest rank
across60raw issue-query samples per size. See evidence JSON for user agent,
fixture bytes, individual samples and raw timings. This is lab evidence.

| Measurement                                         | 10k×20        | 100k×20         |
| --------------------------------------------------- | ------------- | --------------- |
| Import/first bounded preview                        | 227.0–272.0ms | 3128.3–3157.3ms |
| Complete validation                                 | 88.8–98.7ms   | 1409.8–1453.0ms |
| Issue-query p95                                     | 111.3ms       | 1408.0ms        |
| Replacement-import cancel acknowledgement           | 9.6–11.2ms    | 13.4–14.4ms     |
| Validation cancel acknowledgement                   | 0.1–1.4ms     | 0.1–0.2ms       |
| Observed main-thread tasks>=50 ms during processing | none          | none            |

Raw baseline: evidence/worker-performance-2026-12-09-baseline.json at efd20f2.
Raw corrected scan: evidence/worker-performance-2026-12-09.json at abedb3d.
10k issue p95 improved203.2→111.3ms after canonical scans changed500→1000rows
per yield. The10k<2s preview/150ms issue-p95 and100k<500ms cancellation budgets
pass on this machine.100k issue queries remain around1.4s: the150ms target is
for10k, and this is no claim of uniformly fast100k filtering. Peak memory and
all repair/export/recipe paths at full scale remain unverified.

The initial Chromium/WebKit envelope correctness run passed both engines before
the batch change, but list-reporter JSON attachments were not retained. Final
scan change passed44regular Chromium/WebKit journeys and the extended Chromium
benchmark, including in-flight validation cancellation. No final WebKit timing,
Firefox timing, manualAT, field performance or unlimited-scale claim.

## 23 December saved-session envelope

Run only this envelope with:

```sh
npm run test:performance -- performance/sessions.spec.ts --project=chromium --project=webkit
```

Measured product revision 52d98cf6b18b54160d0cffd531f3174078e3aea0, macOS 27.0.1,
Node 24.21.0, Playwright 1.64.1, Vite 8.3.8 development server, headless sequential
engines, no CPU throttling. One fresh sample per engine, not a distribution or
field measurement. Synthetic 100,000×20 CSV, 12,889,063 bytes, one trim step saved
at cursor 0 with one redo step. Fixture generation precedes task observation.
Main-thread original-text equality comparison is included in observed tasks;
startup/module loading may affect timings. Raw engine user agents, all timings,
counts and final original row are retained in evidence/session-performance-
2026-12-23-chromium.json and the corresponding webkit.json.

| Operation                                   | Chromium   | WebKit          |
| ------------------------------------------- | ---------- | --------------- |
| Import first bounded page                   | 2943.6ms   | 1724ms          |
| Worker snapshot preparation                 | 3240.9ms   | 1840ms          |
| Validated IndexedDB save                    | 2771ms     | 2144ms          |
| IndexedDB load and full validation          | 2810.6ms   | 2221ms          |
| Worker atomic restore and active validation | 4449.5ms   | 2936ms          |
| Redo and complete revalidation              | 1223.1ms   | 1219ms          |
| Observed main-thread tasks >=50 ms          | 104ms,99ms | API unavailable |

Both runs verified exact original bytes, 100,000 valid rows, full history/cursor,
redo and the exact final original 20-cell row; no payload-bearing requests.
Saved data was cleared explicitly after each run. This closes a correctness
sample at the bounded row envelope, not a peak-memory or 100-step-history gate.
Storage operations can take several seconds at the cap. No p95, Firefox timing,
production UI interaction metric, cold offline navigation, actual full-device
quota or maximum memory claim. Only one sample per engine was collected;
repeat on release hardware before drawing statistical conclusions.

## History boundary correctness — 24 December

`tests/session-history-limit.spec.ts` verifies100persisted steps on2rows with
cursor99, redo/undo export round trips and failed-save retention. It also checks
custom step authoring at the100-step cap. This is functional coverage, without
instrumented timings. Combined100k×20×100-step responsiveness, peak memory and
cancellation latency at that combined envelope remain release gates. Do not infer
those from the separately measured single-step100kfixture above.

## Combined row/history sample — 26 December

```sh
npm run test:performance -- performance/history.spec.ts --project=chromium --project=webkit
```

Measured product revision e7f5d13f5c97a46be8c7d069e1ae6d14b300a909. Apple M1,
16 GiB RAM, Darwin 27.0.0 arm64, Node 24.21.0, Playwright 1.64.1, Vite development
server, sequential headless engines. One final sample per engine, no throttling;
background machine activity is uncontrolled. This is a reproducible correctness
and lab timing sample, not a percentile, isolated-hardware or field measurement.
An earlier expanded WebKit attempt was invalidated by a configuration edit/Vite
reload; it is not reported as a product failure or a passing measurement.

The synthetic original is 100,000 rows×20 columns,12,589,050 bytes. A custom destination
maps 2 columns (unique string ID and required label), leaving18extras in the immutable
source. 99 ordered exact mappings touch every label; the 100th step targets the last
record with UTF-8, quotes and a newline. Save at cursor99 retains one redo step.
The harness validates saved originals byte-for-byte, restores full history, reparses
three 100k-row exports and checks every exported cell against expected strings,
with redo/undo in between. It prepares a fresh100-step snapshot, cancels another
restore and checks that the prior revision and final original 20-cell row survive.
No payload-bearing request was observed; saved data is explicitly cleared afterward.

| Operation                                  | Chromium                | WebKit            |
| ------------------------------------------ | ----------------------- | ----------------- |
| Validated IndexedDB save                   | 3404.6 ms               | 2837 ms           |
| Load and full validation                   | 3344.3 ms               | 2829 ms           |
| Worker restore and active validation       | 5021.2 ms               | 3637 ms           |
| Three revalidated exports                  | 2060.5/2188.4/2068.5 ms | 1939/2050/2010 ms |
| Redo / undo                                | 1246.9/1398.1 ms        | 1426/1418 ms      |
| Worker snapshot preparation                | 3772.4 ms               | 2281 ms           |
| Cancel restore, including 20 ms send delay | 26.7 ms                 | 29 ms             |
| Observed main-thread tasks≥50 ms           | 165 ms,153 ms           | API unavailable   |

Fixture generation, its initial parse/digest and module loading precede long-task
observation. Save/load validation and CSV round-trip comparisons are included.
The observed Chromium tasks stay below the proposed 200 ms budget and cancellation
below 500 ms in this sample. That does not pass every UI interaction, duplicate-heavy
recipe, 50-column export, near 20 MiB file or low-memory device. These operations still
take seconds at the cap; there is no unlimited-scale claim or timing assertion in CI.

The same harness samples the launched browser's process tree with numeric-only
`ps` output after each previous sample plus100ms. Chromium baseline aggregate RSS
was337,346,560 bytes; sampled peak1,838,071,808 bytes (about1.71 GiB). This includes
fixture/test allocations and shared resident pages counted perprocess; it is not
unique allocated memory, exact peak memory or worker-only memory. Peaks between
samples can be missed. The memory observation starts before fixture generation,
unlike the long-task observation. Saved-session/digest buffers remain a significant
memory cost; smaller-device suitability remains unverified.

**WebKit memory remains unmeasured:** macOS reparents renderer/worker helpers outside
the launcher tree. Its raw launcher RSS is retained and explicitly labeled incomplete;
do not compare it with Chromium or claim a low WebKit footprint. Complete WebKit
memory attribution and representative device testing remain release evidence gaps.
Raw samples, timings, checks, revision, useragents and scope labels are in
`evidence/combined-history-2026-12-26-chromium.json` and the corresponding WebKit file.
The sampler has an assert-based process-tree isolation check and closes its browser
even if sampling fails. It requires a POSIX host with `ps`.

## Final parser revision recheck — 26 December

The compatible PapaParse security patch changes quote/whitespace parsing, so the
same combined harness was rerun from the clean checkout at final product revision
224db9d3db6cea7a534a444a1e6b70b54eec8d92 (PapaParse 5.7.2/types 5.5.3). Both engines
again pass original-byte equality, all 300,000 exported rows/cells across the three
exports, history/cursor/prepare and cancelled-restore revision preservation.
Method, fixture, environment and limitations are the same as above; one fresh
sample per engine, with uncontrolled background activity. Do not infer a statistically
meaningful speed/memory change from these two single-sample runs.

| Operation                                  | Chromium                | WebKit            |
| ------------------------------------------ | ----------------------- | ----------------- |
| Save / load validation                     | 3458/3390.1 ms          | 2911/2965 ms      |
| Restore / snapshot preparation             | 5002.2/3829.9 ms        | 3634/2299 ms      |
| Three exports                              | 2009.5/2143.8/2044.3 ms | 1897/2018/1975 ms |
| Redo / undo                                | 1371.1/1363 ms          | 1407/1381 ms      |
| Cancel restore, including 20 ms send delay | 27.1 ms                 | 27 ms             |
| Observed main-thread tasks≥50 ms           | 162 ms,157 ms           | API unavailable   |

Chromium sampled aggregate process RSS peak was 1,922,203,648 bytes (~1.79 GiB),
including test allocations/shared pages. WebKit launcher-only memory remains
incomplete and is not a footprint comparison. Exact peak/unique worker memory,
smaller-device suitability and worst-case duplicate/50-field histories are still
unverified. Current raw evidence is `evidence/combined-history-2026-12-26-papaparse572-chromium.json`
and the corresponding WebKit file; the earlier product-revision raw files remain
available separately. No current-head Firefox timing or field metric is claimed.

## Isolated WebKit helper memory — 29 December

The same combined history command now measures reparented macOS WebKit helpers
from the exact Playwright installation directory. The pool must be empty before
launch; every sample rejects a second launcher. System WebKit and adjacent
installations are excluded, and helpers already in the launcher tree count once.
The pool must be empty again after owned-browser shutdown. Process inspection
reads executable paths and numeric PID/PPID/RSS, never arguments or environment;
only aggregate numbers are retained in evidence. Eight unit cases cover tree
ordering, helper inclusion, directory boundaries, concurrency and malformed data.

Product revision665eeefbe3cd2aa133b2e7b931448d4959b6e12d, with the new sampler
tooling; same Apple M1/16GiB, Darwin27.0.0arm64, Node24.21.0, Playwright1.64.1 and
development-server method as26December. One fresh sample per engine. All original,
100-step history,300k exported rows/cells and cancelled-restore checks pass. Raw
samples are `evidence/combined-history-2026-12-29-chromium.json` and `-webkit.json`.

| Measurement                        | Chromium                  | WebKit                    |
| ---------------------------------- | ------------------------- | ------------------------- |
| Sample count                       | 184                       | 176                       |
| Baseline aggregate RSS             | 341,491,712B              | 422,608,896B              |
| Sampled aggregate RSS peak         | 1,736,523,776B (~1.62GiB) | 1,725,382,656B (~1.61GiB) |
| Reparented helpers included        | 0                         | 3                         |
| Save/load validation               | 3361/3345ms               | 2878/3009ms               |
| Restore/snapshot preparation       | 5662/3720ms               | 3920/2384ms               |
| Three exports                      | 2199/2125/1972ms          | 1820/1977/1924ms          |
| Cancel restore including20ms delay | 26ms                      | 26ms                      |
| Main-thread tasks≥50ms             | 221ms,184ms               | API unavailable           |

**The Chromium221ms task fails the proposed200ms budget in this sample.** Do not
average it away or infer a pass from26December. Source serialization is under
investigation; the timing alone does not identify its cause. This observation is
included in save/load work, not just worker processing.

The new WebKit result closes the launcher-only attribution gap for this isolated
installation on this Mac. It does not prove unique allocations, an exact peak,
worker-only memory or suitability on a smaller device. RSS includes fixture/test
allocations and shared resident pages counted perprocess. Samples are taken after
the previous sample plus100ms; short-lived peer launches or peaks between samples
can be missed. Stop competing benchmarks/browsers before reproducing. No forced GC,
CPU throttling, controlled background load, distribution or field metric is claimed.

## Final frozen-source measurement — 29 December

Exact product/harness revision `1faef251e06ebb6a955e7259efefc3e40df76a7f`;
both reports record no uncommitted program files. SameM1/16GiB/Node24.21.0/
Playwright1.64.1/Darwin27.0.0 development-lab method. Run the same history command
above; one fresh sample per engine, sequential,76.4stotal. All original-byte,
100-step-history/cursor,300k-exported-row/cell,redo/undo,preparedsnapshot and
cancelled-restore checks pass. No payload requests; saved test data cleared.

| Measurement                           | Chromium                  | WebKit                    |
| ------------------------------------- | ------------------------- | ------------------------- |
| Aggregate RSS baseline                | 338,968,576B              | 421,773,312B              |
| Sampled aggregate RSS peak            | 1,972,027,392B (~1.84GiB) | 2,237,628,416B (~2.08GiB) |
| Samples / reparented helpers included | 254/0                     | 245/3                     |
| Save / load validation                | 4698/4546ms               | 4378/4337ms               |
| Restore / snapshot preparation        | 6328/5192ms               | 4562/3749ms               |
| Three exports                         | 2482/3047/2532ms          | 2361/2907/2401ms          |
| Redo / undo                           | 1319/1326ms               | 1345/1330ms               |
| Cancel restore including20ms delay    | 26.2ms                    | 27ms                      |
| Main-thread tasks≥50ms                | None observed             | API unavailable           |

Source serialization now yields between1000-row JSON/UTF8 batches. It retains the
same canonical parsed-Source JSON bytes and unchanged WebCryptoSHA-256, including
Unicode/quotes/newlines/missingcells across batch boundaries. Existing recipes and
saved sessions keep their format/version. A queued-event regression fails on the
old synchronous implementation; cancellation now stops abandoned batches before
hash submission. Final146units and86local/2built-policy cases pass from a fresh
checkout; see [setup evidence](contributor-verification-2026-12-29.md).

The earlier221ms observation remains a failed baseline. No≥50ms task was observed
in this final Chromium sample; that closes the observed budget finding for this
fixture on this machine, not every interaction/input. Elapsed operations are
slower with deliberate yields. RSS also reaches higher values here; a single
uncontrolled-background sample per revision cannot establish a causal memory
change. Full digest buffers still allocate, and1000 rows is not a time guarantee
for near-limit large/control-heavy cells. Do not claim constant memory, universal
200ms responsiveness,50-column worst-case coverage or low-memory-device support.

The final isolated WebKit helper pool was empty before launch and after shutdown;
all3reparented helpers are included. Earlier8008205 WebKit attempts detected a
concurrent launcher or occupied preflight pool. Those runs are invalidations,
retained in `evidence/combined-history-2026-12-29-invalidated-webkit.json`, not passes.
No other browser was stopped. Original29December baseline,intermediate Chromium
and final raw evidence remain separate. Final samples are
`evidence/combined-history-2026-12-29-final-chromium.json` and `-webkit.json`.
Sampling/shared-pages/fixture-allocation/peer-between-samples caveats still apply.
No Firefox/field/representative smaller-device result is available.

### Actual100k inventory UI workflow

```sh
npm run test:performance -- performance/workbench.spec.ts --project=chromium --project=webkit
```

The actual inventory fixture is extended with clean synthetic rows and14extra
columns:100000×20,13,389,122bytes,generated inNode before timing. The operator
confirms mapping,browses issues,previews/applies fill/date/duplicate choices,
undoes/redoes,cancels an export,downloads safe accepted/rejected/receipt/recipe
files,reimports the original and replays the actual downloaded3-step recipe offline.
All99999accepted rows/cells and the excluded row's20originalcells match expectations;
100000=99999accepted+1preservedrejected. ReplayedCSV is byte-identical. Exact IDs,
ambiguous original date,50mountedsource rows,noIDB,no page errors and no external/
payload requests are checked. Actual desktop/360pxWebKit screenshots were inspected.

| UI action plus automation/assert/download wall time | Chromium | WebKit |
| --------------------------------------------------- | -------- | ------ |
| First import + validation                           | 5897ms   | 3892ms |
| Fill preview + apply                                | 2890ms   | 2770ms |
| Date preview + apply                                | 2863ms   | 2780ms |
| Duplicate review + apply                            | 4730ms   | 4662ms |
| Undo + redo                                         | 2842ms   | 2731ms |
| Cancel export UI acknowledgement                    | 76ms     | 67ms   |
| First reviewed CSV download                         | 3774ms   | 3811ms |
| Offline reimport + validation                       | 5984ms   | 4368ms |
| Recipe preview + apply                              | 4253ms   | 4268ms |
| Replayed reviewed CSV download                      | 3743ms   | 3784ms |

Chromium42.5s and correctedWebKit38.9s pass. The firstWebKit50.5s attempt passed
data assertions but incorrectly classified9localBlob download reads as external
requests. The corrected guard allows only this origin's Blob GET/HEAD reads and
still rejects bodies,other methods and external URLs. It does not permit uploads.
The earlier failed assertion is not counted as a pass.

Raw files are `evidence/workbench-envelope-2026-12-29-chromium.json` and `-webkit.json`.
Their revision8008205 is checkoutHEAD: cooperative cancellation and the new UI
harness were uncommitted during measurement, then committed together as1faef25.
This provenance is distinct from the clean exact-head combined measurement above.
Later harness reports list uncommitted program files. One sample perengine and
Playwright walltime, including file transfer/scroll/assert/download overhead, is
not processing-only latency, a distribution, isolated RSS or field performance.

### Recovered exact30December UI evidence

The interrupted run left uncommitted synthetic raw files now retained as
`evidence/workbench-envelope-2026-12-30-chromium.json` and `-webkit.json`. Both
identify exact `e8fd57d2d1d728867eb143bb64de42e17c14f275` and no dirty program files.
They repeat the100k×20/13,389,122byte actual inventory UI contract above, including
fresh replacement consent, all99999accepted cells, one full rejected original and
byte-identical downloaded-recipe replay. Chromium45.5s/WebKit39.7s pass according
to the interrupted checkpoint; raw action samples below are independently retained.
No100k rerun was performed31December.

| Action plus automation/assert/download time | Chromium | WebKit |
| ------------------------------------------- | -------- | ------ |
| First import + validation                   | 6327ms   | 4374ms |
| Fill preview + apply                        | 2891ms   | 2805ms |
| Date preview + apply                        | 2901ms   | 2790ms |
| Duplicate review + apply                    | 5294ms   | 4614ms |
| Undo + redo                                 | 2993ms   | 2772ms |
| Cancel export UI acknowledgement            | 63ms     | 67ms   |
| First reviewed CSV download                 | 4359ms   | 3871ms |
| Offline reimport + validation               | 5927ms   | 3898ms |
| Recipe preview + apply                      | 4769ms   | 4806ms |
| Replayed reviewed CSV download              | 4240ms   | 3899ms |

The Mac/Node/browser provenance is embedded in each raw record. Chromium shared
part of its run with a read-only live browser, so wall times are not isolated lab
comparisons. Neither record measures RSS, long tasks,50-column worst cases, smaller
devices or field experience. The separate29December100k×100history/RSS evidence
remains at1faef25. The31December b98485b domain/worker/storage tree matchese8fd57d;
new focus timing and table-width changes are not a new performance measurement.

## 1 January 2027 exact-commit operator verification

Exact product `ed24827f84f2a269a81d711818755f3087cb9b1e`; no dirty program files.
One sequential 100,000-row × 20-column sample (13,389,122 bytes) per engine on
Apple M1 / 16 GiB, Darwin 27.0.0, Node 24.21.0, installed Chromium 156.0.8078.4
and WebKit Safari 27.2.
No concurrent browser workload. Chromium (48.0 s) and WebKit (47.1 s) pass the complete UI
repair/history/cancel/export/downloaded-recipe/fresh-import/offline-replay contract.
All 99,999 accepted rows/cells and one rejected 20-cell original are exact. Replayed
safe CSV is byte-identical, 50 source rows are mounted, and no page errors, persistence
or external/payload requests occur. Source-column derivation did not change recipe
identity or the observed round trips. This is correctness at the documented sample
envelope, not a speed comparison or unlimited-scale claim.

| Action plus automation/assert/download time | Chromium | WebKit  |
| ------------------------------------------- | -------- | ------- |
| First import + validation                   | 6350 ms  | 4834 ms |
| Fill preview + apply                        | 3409 ms  | 3416 ms |
| Date preview + apply                        | 3390 ms  | 3323 ms |
| Duplicate review + apply                    | 5351 ms  | 5752 ms |
| Undo + redo                                 | 3906 ms  | 3817 ms |
| Cancel export UI acknowledgement            | 59 ms    | 64 ms   |
| First reviewed CSV download                 | 4394 ms  | 4493 ms |
| Offline reimport + validation               | 5895 ms  | 4429 ms |
| Recipe preview + apply                      | 4761 ms  | 5871 ms |
| Replayed reviewed CSV download              | 4248 ms  | 4501 ms |

Raw records: [Chromium](evidence/workbench-envelope-2027-01-01-chromium.json),
[WebKit](evidence/workbench-envelope-2027-01-01-webkit.json). One sample per engine;
Playwright wall times include scrolling, file transfer, assertions and downloads.
No new RSS, long-task, 50-column/large-cell, low-memory-device or field Web Vitals
measurement was made. Earlier combined 100k-row × 100-step history/RSS and worker latency
results retain their own revisions and methods above.
