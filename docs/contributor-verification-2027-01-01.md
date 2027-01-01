# Clean-checkout verification — 1 January 2027

Product revision: `ed24827f84f2a269a81d711818755f3087cb9b1e`.
Apple M1, 16 GiB, Darwin 27.0.0 arm64, Node 24.21.0, Playwright 1.64.1.
An owned detached worktree in an ordinary directory inside the repository used
fresh dependency/build directories and browser contexts. No credential or hosted
service was used. The source/lockfile was not changed for verification.

| Command                                                          | Result                                                                                                   |
| ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `npm ci --offline --no-audit --no-fund`                          | 326 packages installed in 7 s from the existing cache; no registry request or audit                      |
| `npm run check`                                                  | TypeScript, ESLint, Prettier pass                                                                        |
| `npm test`                                                       | 164 tests / 34 files pass                                                                                |
| `npm run build`                                                  | Pass; main 154.86 kB gzip / 516.17 kB raw; worker 149.87 kB raw; asset hashes match the primary checkout |
| `npm run test:e2e:local`                                         | 110 Chromium/WebKit cases pass in 59.2 s                                                                 |
| `npm run test:production -- --project=chromium --project=webkit` | Both built-policy journeys pass in 5.6 s                                                                 |

Existing node-domexception deprecation and unapproved esbuild/fsevents/workerd
install-script warnings remain. No script approval, warning suppression or registry
workaround was added. The existing Vite raw 500 kB advisory remains; gzip fits the
proposed 250 KiB initial budget. This run does not update the vulnerability audit.

This is fresh source/dependency setup on an existing development Mac with a warm
package cache and installed browsers. It is not an independent newcomer, cold
machine, Windows/Linux or human usability study. Local Firefox remains unrun because
of the documented startup issue; current-head Linux/all-engine CI is still a gate.
Built-policy tests emulate Pages headers locally rather than verifying live
enforcement. See [release handoff](release-handoff-2027-01-01.md) for open gates.

The detached checkout was clean after the full sequence. A recursive comparison
confirmed byte-identical `dist` output with the primary build of `ed24827`.
The owned worktree was removed normally without force; unrelated files/checkouts
were preserved. No new program changes followed verification.
