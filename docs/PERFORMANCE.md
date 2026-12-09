# Reproduce the worker envelope measurements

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

Apple M1/16GiB, macOS27.0.1 arm64, Node24.21.0, Playwright1.64.1 Chromium;
Vite8.3.8 development server, sequential headless workers, no CPU throttling.
Production tree abedb3d. Three fresh workers per size; p95 uses nearest rank
across60raw issue-query samples per size. See evidence JSON for user agent,
fixture bytes, individual samples and raw timings. This is lab evidence.

| Measurement                                        | 10k×20        | 100k×20         |
| -------------------------------------------------- | ------------- | --------------- |
| Import/first bounded preview                       | 227.0–272.0ms | 3128.3–3157.3ms |
| Complete validation                                | 88.8–98.7ms   | 1409.8–1453.0ms |
| Issue-query p95                                    | 111.3ms       | 1408.0ms        |
| Replacement-import cancel acknowledgement          | 9.6–11.2ms    | 13.4–14.4ms     |
| Validation cancel acknowledgement                  | 0.1–1.4ms     | 0.1–0.2ms       |
| Observed main-thread tasks>=50ms during processing | none          | none            |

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
