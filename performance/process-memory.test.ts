import { describe, expect, it } from "vitest";
import { browserProcesses, readProcessList } from "./process-memory";

const directory = "/cache with spaces/webkit-2370";
const launcher = `${directory}/Playwright.app/Contents/MacOS/Playwright`;
const helper = `${directory}/com.apple.WebKit.WebContent.xpc/Contents/MacOS/com.apple.WebKit.WebContent.Development`;

describe("isolated browser memory accounting", () => {
  it("walks unordered descendants without including an unrelated tree", () => {
    const list = readProcessList(
      "3 2 30 /renderer\n1 0 10 /shell\n2 1 20 /browser\n9 0 90 /other",
    );
    expect(
      browserProcesses(list, 1).map(({ pid, rss, reparented }) => ({
        pid,
        rss,
        reparented,
      })),
    ).toEqual([
      { pid: 3, rss: 30 * 1024, reparented: false },
      { pid: 1, rss: 10 * 1024, reparented: false },
      { pid: 2, rss: 20 * 1024, reparented: false },
    ]);
  });

  it("includes orphan WebKit helpers once and excludes system/adjacent installations", () => {
    const list = readProcessList(
      `1 0 10 /shell\n2 1 20 ${launcher}\n3 1 30 ${helper}\n4 0 40 ${directory}-other/helper\n5 0 50 /System/Library/WebKit/helper`,
    );
    expect(
      browserProcesses(list, 1, directory).map(({ pid, reparented }) => ({
        pid,
        reparented,
      })),
    ).toEqual([
      { pid: 1, reparented: false },
      { pid: 2, reparented: false },
      { pid: 3, reparented: false },
    ]);
    list[2]!.parent = 0;
    const sample = browserProcesses(list, 1, directory);
    expect(sample.map(({ pid }) => pid)).toEqual([1, 2, 3]);
    expect(sample[2]!.reparented).toBe(true);
    expect(sample.reduce((sum, process) => sum + process.rss, 0)).toBe(
      60 * 1024,
    );
  });

  it("rejects a concurrent launcher instead of producing contaminated evidence", () => {
    const list = readProcessList(
      `1 0 10 /shell\n2 1 20 ${launcher}\n3 0 30 ${launcher}`,
    );
    expect(() => browserProcesses(list, 1, directory)).toThrow(
      "Concurrent WebKit launcher",
    );
  });

  it("fails when the observed root exited", () => {
    expect(() =>
      browserProcesses(readProcessList(`2 0 20 ${helper}`), 1, directory),
    ).toThrow("unavailable");
  });

  it.each(["", "1 0 NaN /browser", "1 0 -10 /browser", "1 0 10"])(
    "rejects malformed ps rows: %s",
    (text) => {
      expect(() => readProcessList(text)).toThrow(
        "Invalid process memory sample",
      );
    },
  );
});
