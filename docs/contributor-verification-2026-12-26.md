# Clean-checkout verification — 26 December 2026

Verified product revision 224db9d3db6cea7a534a444a1e6b70b54eec8d92 on Apple M1/
16 GiB, Darwin 27.0.0 arm64, Node 24.21.0 and Playwright 1.64.1. A detached worktree
inside this repository had no inherited `node_modules`, build output or browser
state. `npm ci` installed the committed lockfile. After the source-only cancellation
fix and compatible parser patch, the same owned worktree advanced to 224db9d and a
second fresh `npm ci` removed/reinstalled its dependencies before final verification.

| Command in detached checkout                                     | Actual outcome                                                                        |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `npm ci --offline --no-audit --no-fund`                          | 326 packages installed in 8 s at final revision; registry cache was already populated |
| `npm run check`                                                  | TypeScript, ESLint and Prettier passed                                                |
| `npm test`                                                       | 129 tests across 29 files passed                                                      |
| `npm run build`                                                  | Passed; main JS 152.23 kB gzip, worker 148.90 kB raw                                  |
| `npm run test:e2e:local`                                         | All 66 Chromium/WebKit cases passed in 48.1 s                                         |
| `npm run test:production -- --project=chromium --project=webkit` | Both built-policy journeys passed in 4.6 s                                            |

No secret/account or hosted service was needed. npm warned about a deprecated
transitive `node-domexception` and unapproved install hooks in esbuild/fsevents/
workerd. No hook approval was added or warning suppressed; the recorded check/build/
browser journeys passed. Build retains Vite's raw 500 kB chunk-size advisory; gzip
remains below the plan's 250 KiB initial-JS budget. That is bundle size, not field
performance. The production browser test reads built Pages headers and emulates
their global policy; it does not certify Cloudflare delivery or cache rules.

This is a clean source/dependency checkout on an existing development Mac. npm used
a warm registry cache and installed Playwright engines were already on the host.
It is not an independent newcomer, cold-network, fresh-OS or Linux/Windows setup
study. Local Firefox was not run because of the documented startup issue. Current
head Linux CI/all three engines, manual assistive technology and actual human feedback
remain unverified. Do not close those gates from the results above.

The full suite includes parser boundaries/strings, stale/cancelled worker jobs,
inventory/custom repairs, exact accepted/rejected/recipe/receipt round trips,
history consent, device-save/reload/redo, queued-lock controls, quota/corruption
recovery, keyboard/focus, offline after initial load, privacy checks and axe.
The specialized combined row/history measurement is documented separately in
[PERFORMANCE.md](PERFORMANCE.md), with raw samples and memory caveats.

Follow [CONTRIBUTING.md](../CONTRIBUTING.md) for the normal contributor commands.
Temporary checkout/server resources are owned by this verification run and removed
after evidence extraction. No unrelated worktree or branch was changed. The
following contributor/evidence documentation commit does not change product code.
