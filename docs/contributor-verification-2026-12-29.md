# Clean-checkout verification — 29 December 2026

Verified frozen product revision `1faef251e06ebb6a955e7259efefc3e40df76a7f` on
Apple M1 / 16 GiB, Darwin 27.0.0 arm64, Node 24.21.0 and Playwright 1.64.1. A detached
worktree inside this repository used a fresh dependency installation, build output
and browser contexts. No application account, credential or hosted service was needed.

| Command                                                          | Actual result                                                 |
| ---------------------------------------------------------------- | ------------------------------------------------------------- |
| `npm ci --offline --no-audit --no-fund`                          | 326packages installed in14s from the existing registry cache  |
| `npm run check`                                                  | TypeScript,ESLint,Prettier pass                               |
| `npm test`                                                       | 146tests/32files pass                                         |
| `npm run build`                                                  | Pass; main154.36kBgzip/514.55kBraw, deferredworker149.81kBraw |
| `npm run test:e2e:local`                                         | 86Chromium/WebKit cases pass,2.1min                           |
| `npm run test:production -- --project=chromium --project=webkit` | Both built-policy journeys pass,6.3s                          |

The initial verification worktree was mistakenly placed under `.git`. Install,
check, 145 units and build passed at the earlier 8008205 revision; after updating to
1faef25, 146 units/check/build also passed there. Vite correctly refused to serve
application files from that denied directory. The owned browser run was stopped;
those browser failures are invalid setup evidence, not product regressions or
passes. The worktree was moved to an ordinary directory inside the repository and
a fresh `npm ci` plus the entire command sequence above passed. Vite's security
policy was retained. Put future verification checkouts in normal directories;
never relax the `.git` denial to make a benchmark pass.

The owned checkout was clean after tests and removed with `git worktree remove`.
No unrelated checkout, browser, branch or file was deleted. npm's existing
node-domexception deprecation and unapproved esbuild/fsevents/workerd hook warnings
remain disclosed; no hook approval or warning suppression was added. Vite's raw
500 kB chunk advisory remains, while initial JS stays below the250 KiB gzip proposal.

This is a clean source/dependency checkout on an existing development Mac with warm
registry cache and already installed browsers. It is not a cold machine, independent
newcomer or Linux/Windows setup study. Local Firefox was not run because of its
documented startup failure; current-head Linux/all-engine CI remains required.
The production suite reads the built Pages headers and emulates their global policy;
it cannot establish that Cloudflare serves them. Manual AT/OS/device work and human
feedback remain unverified. The separate 100k UI and combined-history measurements
have their own methods/provenance in [PERFORMANCE.md](PERFORMANCE.md).
