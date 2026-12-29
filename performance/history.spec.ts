import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import os from "node:os";
import type { Reply, Request } from "../src/worker/protocol";
import { isolatedWebKitDirectory, sampleProcessMemory } from "./process-memory";

test("measure combined 100k-row 100-step saved history and exact exports", async ({
  playwright,
  browserName,
}, testInfo) => {
  test.setTimeout(240_000);
  const webkitDirectory =
    browserName === "webkit" && os.platform() === "darwin"
      ? await isolatedWebKitDirectory(playwright.webkit.executablePath())
      : undefined;
  const server = await playwright[browserName].launchServer();
  let stopMemory: Awaited<ReturnType<typeof sampleProcessMemory>> | undefined;
  try {
    const browser = await playwright[browserName].connect(server.wsEndpoint());
    const page = await browser.newPage();
    const payloads: string[] = [];
    page.on("request", (request) => {
      if (request.postData() || !["GET", "HEAD"].includes(request.method()))
        payloads.push(request.url());
    });
    await page.goto("http://127.0.0.1:4171");
    stopMemory = await sampleProcessMemory(
      server.process().pid!,
      webkitDirectory,
    );
    const sample = await page.evaluate(async () => {
      const csv = [
        "id,label," +
          Array.from({ length: 18 }, (_, i) => `extra_${i}`).join(","),
        ...Array.from({ length: 100_000 }, (_, i) =>
          [`000${i}`, " Label ", ...Array<string>(18).fill("value")].join(","),
        ),
      ].join("\r\n");
      const original = new Blob([csv]);
      const storagePath = "/src/storage/sessions.ts";
      const recipePath = "/src/domain/recipe.ts";
      const csvPath = "/src/domain/csv.ts";
      const {
        saveSession,
        loadSession,
        clearSession,
      }: typeof import("../src/storage/sessions") = await import(
        /* @vite-ignore */ storagePath
      );
      const { sourceDigest }: typeof import("../src/domain/recipe") =
        await import(/* @vite-ignore */ recipePath);
      const { parseCsv }: typeof import("../src/domain/csv") = await import(
        /* @vite-ignore */ csvPath
      );
      const source = await parseCsv(original, { delimiter: ",", header: true });
      const snapshot = {
        version: 1,
        originalName: "combined-envelope.csv",
        original,
        options: { delimiter: ",", header: true },
        recipe: {
          version: 2,
          destination: {
            version: 1,
            id: "notes",
            label: "Notes",
            fields: [
              {
                id: "id",
                label: "ID",
                type: "string",
                required: true,
                unique: true,
              },
              {
                id: "label",
                label: "Label",
                type: "string",
                required: true,
                unique: false,
              },
            ],
          },
          source: {
            headers: source.headers,
            digest: await sourceDigest(source),
          },
          mapping: { id: 0, label: 1 },
          steps: [
            ...Array.from({ length: 99 }, (_, i) => ({
              operation: "map-value",
              column: 1,
              from: i % 2 === 0 ? " Label " : " Changed ",
              to: i % 2 === 0 ? " Changed " : " Label ",
            })),
            {
              operation: "set-cell",
              column: 1,
              rowId: "row:100000",
              value: 'é, "quoted"\n=literal',
            },
          ],
        },
        cursor: 99,
      };
      const worker = new Worker("/src/worker/import.worker.ts", {
        type: "module",
      });
      const timings: Record<string, number> = {};
      const longTasks: { start: number; duration: number }[] = [];
      const supportsTasks =
        PerformanceObserver.supportedEntryTypes.includes("longtask");
      const observer = supportsTasks
        ? new PerformanceObserver((list) => {
            longTasks.push(
              ...list.getEntries().map(({ startTime, duration }) => ({
                start: startTime,
                duration,
              })),
            );
          })
        : null;
      const send = (request: Request) =>
        new Promise<Reply>((resolve, reject) => {
          worker.onerror = () => reject(new Error("Worker failed"));
          worker.onmessage = (event: MessageEvent<Reply>) => {
            if (event.data.type !== "progress") resolve(event.data);
          };
          worker.postMessage(request);
        });
      async function time<T>(
        name: string,
        operation: () => Promise<T>,
      ): Promise<T> {
        const before = performance.now();
        const result = await operation();
        timings[name] = performance.now() - before;
        return result;
      }
      const identity = {
        sessionId: "combined-envelope",
        requestId: "restore",
        revision: 0,
      };
      try {
        await new Promise((resolve) => setTimeout(resolve, 50));
        observer?.observe({ type: "longtask" });
        const observationStart = performance.now();
        await time("saveMs", () => saveSession(snapshot, true));
        const saved = await time("loadValidateMs", () => loadSession());
        if (saved.state !== "ready") throw new Error(saved.state);
        const bytesEqual = (await saved.snapshot.original.text()) === csv;
        const restored = await time("restoreMs", () =>
          send({
            ...identity,
            type: "RESTORE_SESSION",
            snapshot: saved.snapshot,
            replaceCurrent: true,
          }),
        );
        if (restored.type !== "session_restored")
          throw new Error(JSON.stringify(restored));
        const exports = [];
        for (let revision = 1; revision <= 3; revision++) {
          const exported = await time(`export${revision}Ms`, () =>
            send({
              ...identity,
              revision,
              type: "EXPORT_DESTINATION",
              options: { mode: "raw", allowPartial: false },
            }),
          );
          if (exported.type !== "destination_exported")
            throw new Error(JSON.stringify(exported));
          const rows = await parseCsv(exported.result.clean, {
            delimiter: ",",
            header: true,
          });
          exports.push({
            total: exported.result.receipt.total,
            accepted: exported.result.receipt.accepted,
            rejected: exported.result.receipt.rejected,
            rows: rows.rows.length,
            allRowsExact: rows.rows.every(
              (row, index) =>
                row.cells.length === 2 &&
                row.cells[0] === `000${index}` &&
                row.cells[1] ===
                  (revision === 2 && index === 99_999
                    ? 'é, "quoted"\n=literal'
                    : " Changed "),
            ),
            first: rows.rows[0]!.cells,
            last: rows.rows.at(-1)!.cells,
          });
          if (revision < 3) {
            const moved = await time(revision === 1 ? "redoMs" : "undoMs", () =>
              send({
                ...identity,
                revision,
                type: "MOVE_DESTINATION_HISTORY",
                direction: revision === 1 ? "redo" : "undo",
              }),
            );
            if (moved.type !== "destination_recipe_committed")
              throw new Error(JSON.stringify(moved));
          }
        }
        const prepared = await time("prepareMs", () =>
          send({
            ...identity,
            revision: 3,
            type: "PREPARE_SESSION",
            mapping: {
              asset_id: null,
              label: null,
              category: null,
              location: null,
              inspection_date: null,
              quantity: null,
            },
          }),
        );
        if (prepared.type !== "session_prepared")
          throw new Error(JSON.stringify(prepared));
        // Cancel restore before it can replace the already restored source/history.
        const cancelled = await time(
          "cancelRestoreMs",
          () =>
            new Promise<Reply>((resolve) => {
              worker.onmessage = (event: MessageEvent<Reply>) => {
                if (event.data.type === "cancelled") resolve(event.data);
              };
              const request = {
                ...identity,
                revision: 3,
                requestId: "cancel-restore",
              };
              worker.postMessage({
                ...request,
                type: "RESTORE_SESSION",
                snapshot: saved.snapshot,
                replaceCurrent: true,
              });
              setTimeout(
                () => worker.postMessage({ ...request, type: "CANCEL" }),
                20,
              );
            }),
        );
        const last = await send({
          ...identity,
          revision: 3,
          type: "GET_ROWS",
          page: 1999,
        });
        await new Promise((resolve) => setTimeout(resolve, 50));
        longTasks.push(
          ...(observer?.takeRecords().map(({ startTime, duration }) => ({
            start: startTime,
            duration,
          })) ?? []),
        );
        return {
          bytes: original.size,
          rows: 100_000,
          columns: 20,
          historyLength: saved.snapshot.recipe.steps.length,
          cursor: saved.snapshot.cursor,
          bytesEqual,
          timings,
          longTasks: supportsTasks
            ? longTasks.map((entry) => ({
                ...entry,
                start: entry.start - observationStart,
              }))
            : null,
          restored: {
            total: restored.total,
            valid: restored.result.valid,
            stepCount: restored.stepCount,
            redoCount: restored.redoCount,
          },
          exports,
          cancelled: cancelled.type,
          prepared: {
            cursor: prepared.snapshot.cursor,
            historyLength: prepared.snapshot.recipe.steps.length,
          },
          lastOriginal: last.type === "page" ? last.rows.at(-1) : null,
        };
      } finally {
        observer?.disconnect();
        worker.terminate();
        await clearSession();
      }
    });
    const memory = await stopMemory();
    stopMemory = undefined;
    const userAgent = await page.evaluate(() => navigator.userAgent);
    await server.close();
    if (webkitDirectory) {
      await expect
        .poll(
          async () => {
            await isolatedWebKitDirectory(playwright.webkit.executablePath());
            return true;
          },
          {
            timeout: 5000,
            message: "Owned WebKit helpers must exit after browser close",
          },
        )
        .toBe(true);
    }
    await testInfo.attach("combined-history-performance.json", {
      contentType: "application/json",
      body: JSON.stringify(
        {
          recordedAt: new Date().toISOString(),
          revision: execFileSync("git", ["rev-parse", "HEAD"], {
            encoding: "utf8",
          }).trim(),
          uncommittedProgramFiles: execFileSync(
            "git",
            ["diff", "--name-only", "--", "src"],
            { encoding: "utf8" },
          )
            .trim()
            .split("\n")
            .filter(Boolean),
          environment: {
            platform: os.platform(),
            release: os.release(),
            arch: os.arch(),
            cpu: os.cpus()[0]?.model,
            totalMemory: os.totalmem(),
            node: process.version,
            browserName,
            userAgent,
          },
          sample,
          memory: {
            ...memory,
            isolatedWebKitPoolEmptyAfterClose: webkitDirectory ? true : null,
          },
        },
        null,
        2,
      ),
    });
    expect(sample.bytesEqual).toBe(true);
    expect(sample.historyLength).toBe(100);
    expect(sample.cursor).toBe(99);
    expect(sample.prepared).toEqual({ cursor: 99, historyLength: 100 });
    expect(sample.restored).toEqual({
      total: 100_000,
      valid: 100_000,
      stepCount: 99,
      redoCount: 1,
    });
    for (const [index, exported] of sample.exports.entries())
      expect(exported).toEqual({
        total: 100_000,
        accepted: 100_000,
        rejected: 0,
        rows: 100_000,
        allRowsExact: true,
        first: ["0000", " Changed "],
        last: ["00099999", index === 1 ? 'é, "quoted"\n=literal' : " Changed "],
      });
    expect(sample.cancelled).toBe("cancelled");
    expect(sample.lastOriginal).toMatchObject({
      rowId: "row:100000",
      cells: ["00099999", " Label ", ...Array<string>(18).fill("value")],
    });
    expect(payloads).toEqual([]);
  } finally {
    try {
      if (stopMemory) await stopMemory();
    } finally {
      // Closing the launch server also closes its connected browser on sampling errors.
      await server.close();
    }
  }
});
