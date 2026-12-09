import { test, expect } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

test("measure bounded real-worker envelope", async ({
  page,
  browserName,
}, testInfo) => {
  test.setTimeout(360_000);
  const payloads: string[] = [];
  page.on("request", (request) => {
    if (request.postData() || !["GET", "HEAD"].includes(request.method()))
      payloads.push(request.url());
  });
  await page.goto("/");
  const samples = [];
  for (const count of [10_000, 100_000]) {
    for (let sample = 0; sample < 3; sample++) {
      samples.push(
        await page.evaluate(
          async ({ count, sample }) => {
            const worker = new Worker("/src/worker/import.worker.ts", {
              type: "module",
            });
            const mapping = {
              asset_id: 0,
              label: 1,
              category: 2,
              location: 3,
              inspection_date: 4,
              quantity: 5,
            };
            const identity = { sessionId: "performance", revision: 0 };
            const headers = [
              ...Object.keys(mapping),
              ...Array.from({ length: 14 }, (_, i) => `extra_${i}`),
            ];
            const csv =
              headers.join(",") +
              "\n" +
              Array.from({ length: count }, (_, i) =>
                [
                  `000${i}`,
                  "Label",
                  "Equipment",
                  "Hall",
                  "2026-02-01",
                  "1",
                  ...Array(14).fill("value"),
                ].join(","),
              ).join("\n");
            const file = new Blob([csv]);
            const longTasks: number[] = [];
            const supported =
              PerformanceObserver.supportedEntryTypes.includes("longtask");
            const observer = supported
              ? new PerformanceObserver((list) => {
                  longTasks.push(
                    ...list.getEntries().map((entry) => entry.duration),
                  );
                })
              : null;
            const progress: number[] = [];
            const send = (
              request: Request,
              cancelOnProgress = false,
              cancelAfterMs?: number,
            ) =>
              new Promise<Reply>((resolve, reject) => {
                let cancelTimer: ReturnType<typeof setTimeout> | undefined;
                const cancel = () => {
                  if (cancelStarted !== null) return;
                  cancelStarted = performance.now();
                  worker.postMessage({
                    ...identity,
                    requestId: request.requestId,
                    type: "CANCEL",
                  });
                };
                worker.onerror = () => {
                  clearTimeout(cancelTimer);
                  reject(new Error("Worker failed"));
                };
                worker.onmessage = (event: MessageEvent<Reply>) => {
                  if (event.data.type === "progress") {
                    progress.push(event.data.rows);
                    if (cancelOnProgress) cancel();
                  } else {
                    clearTimeout(cancelTimer);
                    resolve(event.data);
                  }
                };
                worker.postMessage(request);
                if (cancelAfterMs !== undefined)
                  cancelTimer = setTimeout(cancel, cancelAfterMs);
              });
            let cancelStarted: number | null = null;
            try {
              // Generate the fixture before observation: measure processing, not fixture allocation.
              await new Promise((resolve) => setTimeout(resolve, 50));
              observer?.observe({ type: "longtask" });
              const start = performance.now();
              const imported = await send({
                ...identity,
                requestId: "import",
                type: "IMPORT",
                file,
                options: { delimiter: ",", header: true },
              });
              const importMs = performance.now() - start;
              const validateStart = performance.now();
              const validated = await send({
                ...identity,
                requestId: "validate",
                type: "VALIDATE_INVENTORY",
                mapping,
              });
              const validationMs = performance.now() - validateStart;
              const issueTimes = [];
              for (let i = 0; i < 20; i++) {
                const before = performance.now();
                const issues = await send({
                  ...identity,
                  requestId: `issues:${i}`,
                  type: "GET_ISSUES",
                  mapping,
                  page: 0,
                  filter: { field: null, code: null },
                });
                if (issues.type !== "issues" || issues.result.total !== 0)
                  throw new Error("Unexpected issues");
                issueTimes.push(performance.now() - before);
              }
              const last = await send({
                ...identity,
                requestId: "last",
                type: "GET_ROWS",
                page: count / 50 - 1,
              });
              const cancelled = await send(
                {
                  ...identity,
                  requestId: "cancel-import",
                  type: "IMPORT",
                  file,
                  options: { delimiter: ",", header: true },
                },
                true,
              );
              const cancelMs =
                cancelStarted === null
                  ? null
                  : performance.now() - cancelStarted;
              cancelStarted = null;
              const validationCancelled = await send(
                {
                  ...identity,
                  requestId: "cancel-validation",
                  type: "VALIDATE_INVENTORY",
                  mapping,
                },
                false,
                50,
              );
              const validationCancelMs =
                cancelStarted === null
                  ? null
                  : performance.now() - cancelStarted;
              // Cancellation must preserve the previously confirmed source.
              const retained = await send({
                ...identity,
                requestId: "retained",
                type: "GET_ROWS",
                page: count / 50 - 1,
              });
              await new Promise((resolve) => setTimeout(resolve, 50));
              longTasks.push(
                ...(observer?.takeRecords().map((entry) => entry.duration) ??
                  []),
              );
              return {
                count,
                sample,
                bytes: file.size,
                importMs,
                validationMs,
                issueTimes,
                cancelMs,
                validationCancelMs,
                validationCancelled,
                longTasks: supported ? longTasks : null,
                progressEvents: progress.length,
                imported,
                validated,
                last,
                cancelled,
                retained,
              };
            } finally {
              observer?.disconnect();
              worker.terminate();
            }
          },
          { count, sample },
        ),
      );
    }
  }
  for (const result of samples) {
    expect(result.imported).toMatchObject({
      type: "imported",
      total: result.count,
    });
    expect(result.validated).toMatchObject({
      type: "validated",
      result: { total: result.count, valid: result.count, rejected: 0 },
    });
    expect(
      result.imported.type === "imported" && result.imported.headers,
    ).toHaveLength(20);
    expect(result.last.type === "page" && result.last.rows).toHaveLength(50);
    if (result.last.type === "page")
      expect(result.last.rows[49]?.cells).toEqual([
        `000${result.count - 1}`,
        "Label",
        "Equipment",
        "Hall",
        "2026-02-01",
        "1",
        ...Array(14).fill("value"),
      ]);
    expect(result.last).toMatchObject({
      type: "page",
      rows: expect.arrayContaining([
        expect.objectContaining({
          rowId: `row:${result.count}`,
          cells: expect.arrayContaining([`000${result.count - 1}`]),
        }),
      ]),
    });
    expect(result.retained).toEqual({ ...result.last, requestId: "retained" });
    expect(result.cancelled.type).toBe("cancelled");
    expect(result.validationCancelled.type).toBe("cancelled");
    expect(result.validationCancelMs).not.toBeNull();
    expect(result.progressEvents).toBeGreaterThan(0);
    expect(result.cancelMs).not.toBeNull();
  }
  expect(payloads).toEqual([]);
  await testInfo.attach("worker-performance.json", {
    body: JSON.stringify(
      {
        browserName,
        userAgent: await page.evaluate(() => navigator.userAgent),
        samples,
      },
      null,
      2,
    ),
    contentType: "application/json",
  });
});
