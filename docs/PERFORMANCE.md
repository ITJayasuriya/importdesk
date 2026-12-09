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
