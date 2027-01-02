import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dirname, join, sep } from "node:path";

const run = promisify(execFile);

export function readProcessList(text: string) {
  return text
    .trim()
    .split("\n")
    .map((line) => {
      const match = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(.+)$/.exec(line);
      if (!match) throw new Error("Invalid process memory sample");
      return {
        pid: Number(match[1]),
        parent: Number(match[2]),
        rss: Number(match[3]) * 1024,
        executable: match[4]!,
      };
    });
}
type ProcessInfo = ReturnType<typeof readProcessList>[number];

async function processes() {
  // Executable paths only: never read command arguments or environment variables.
  const { stdout } = await run("ps", ["-axo", "pid=,ppid=,rss=,comm="]);
  return readProcessList(stdout);
}

export function browserProcesses(
  processes: ProcessInfo[],
  root: number,
  webkitDirectory?: string,
) {
  if (!processes.some(({ pid }) => pid === root))
    throw new Error("Browser process tree is unavailable");
  const ids = new Set([root]);
  let size;
  do {
    size = ids.size;
    for (const process of processes)
      if (ids.has(process.parent)) ids.add(process.pid);
  } while (ids.size !== size);
  if (webkitDirectory) {
    const launcher = join(
      webkitDirectory,
      "Playwright.app/Contents/MacOS/Playwright",
    );
    const peer = processes.find(
      ({ pid, executable }) => executable === launcher && !ids.has(pid),
    );
    if (peer)
      throw new Error(
        `Concurrent WebKit launcher would contaminate memory evidence (PID ${peer.pid}, parent ${peer.parent}, observed root ${root})`,
      );
  }
  return processes
    .filter(
      ({ pid, executable }) =>
        ids.has(pid) ||
        (webkitDirectory && executable.startsWith(webkitDirectory + sep)),
    )
    .map((process) => ({ ...process, reparented: !ids.has(process.pid) }));
}

// Run before launching: a directory-wide pool is attributable only when isolated.
export async function isolatedWebKitDirectory(executablePath: string) {
  const directory = dirname(executablePath);
  if (
    (await processes()).some(({ executable }) =>
      executable.startsWith(directory + sep),
    )
  )
    throw new Error(
      "Close other Playwright WebKit processes before measuring memory",
    );
  return directory;
}

export async function sampleProcessMemory(
  root: number,
  webkitDirectory?: string,
) {
  const samples: {
    elapsedMs: number;
    rssBytes: number;
    processes: number;
    reparentedHelpers: number;
    reparentedHelperBytes: number;
  }[] = [];
  const started = performance.now();
  let stopped = false;
  let timer: ReturnType<typeof setTimeout>;
  async function sample() {
    const tree = browserProcesses(await processes(), root, webkitDirectory);
    const helpers = tree.filter(({ reparented }) => reparented);
    samples.push({
      elapsedMs: performance.now() - started,
      rssBytes: tree.reduce((sum, process) => sum + process.rss, 0),
      processes: tree.length,
      reparentedHelpers: helpers.length,
      reparentedHelperBytes: helpers.reduce(
        (sum, process) => sum + process.rss,
        0,
      ),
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
        "ps RSS sum sampled after each prior sample plus 100ms; shared pages double-counted; peaks between samples may be missed",
      coverage: webkitDirectory
        ? "Launched browser tree plus reparented helpers from the isolated Playwright WebKit installation; prelaunch pool empty and concurrent launchers rejected. Other launches between samples can go undetected. Not unique allocated, exact peak or worker-only memory."
        : "Launched browser and descendants only; reparented helpers excluded. Not unique allocated, exact peak or worker-only memory.",
      baselineBytes: samples[0]!.rssBytes,
      sampledPeakBytes: Math.max(...samples.map(({ rssBytes }) => rssBytes)),
      samples,
    };
  };
}
