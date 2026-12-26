import { execFile } from "node:child_process";
import { promisify } from "node:util";
import assert from "node:assert/strict";

const run = promisify(execFile);

// RSS sums include shared pages more than once and omit reparented OS helpers.
function processTree(text: string, root: number) {
  const processes = text
    .trim()
    .split("\n")
    .map((line) => {
      const [pid, parent, rss] = line.trim().split(/\s+/).map(Number);
      return { pid: pid!, parent: parent!, rss: rss! * 1024 };
    });
  const ids = new Set([root]);
  let size;
  do {
    size = ids.size;
    for (const process of processes)
      if (ids.has(process.parent)) ids.add(process.pid);
  } while (ids.size !== size);
  return processes.filter(({ pid }) => ids.has(pid));
}
assert.deepEqual(processTree("3 2 30\n1 0 10\n2 1 20\n9 0 90", 1), [
  { pid: 3, parent: 2, rss: 30 * 1024 },
  { pid: 1, parent: 0, rss: 10 * 1024 },
  { pid: 2, parent: 1, rss: 20 * 1024 },
]);

export async function sampleProcessMemory(root: number) {
  const samples: { elapsedMs: number; rssBytes: number; processes: number }[] =
    [];
  const started = performance.now();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  async function sample() {
    const { stdout } = await run("ps", ["-axo", "pid=,ppid=,rss="]);
    const tree = processTree(stdout, root);
    if (!tree.length) throw new Error("Browser process tree is unavailable");
    samples.push({
      elapsedMs: performance.now() - started,
      rssBytes: tree.reduce((sum, process) => sum + process.rss, 0),
      processes: tree.length,
    });
  }
  await sample();
  let pending: Promise<void> = Promise.resolve();
  let failure: unknown;
  function schedule() {
    timer = setTimeout(() => {
      pending = sample()
        .then(() => {
          if (!stopped) schedule();
        })
        .catch((error: unknown) => {
          failure = error;
        });
    }, 100);
  }
  schedule();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await pending;
    if (failure) throw failure;
    await sample();
    return {
      method:
        "ps RSS sum of launched browser PID and descendants, sampled after each prior sample plus 100ms; shared pages double-counted; reparented helpers excluded; peaks between samples may be missed",
      baselineBytes: samples[0]!.rssBytes,
      sampledPeakBytes: Math.max(...samples.map(({ rssBytes }) => rssBytes)),
      samples,
    };
  };
}
