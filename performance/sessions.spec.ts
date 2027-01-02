import { expect, test } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

test("measure 100k original session save and reopen envelope", async ({
  page,
  browserName,
}, testInfo) => {
  test.setTimeout(180_000);
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  await page.goto("/");
  const sample = await page.evaluate(async () => {
    const count = 100_000;
    const mapping = {
      asset_id: 0,
      label: 1,
      category: 2,
      location: 3,
      inspection_date: 4,
      quantity: 5,
    };
    const csv =
      [
        ...Object.keys(mapping),
        ...Array.from({ length: 14 }, (_, i) => `extra_${i}`),
      ].join(",") +
      "\n" +
      Array.from({ length: count }, (_, i) =>
        [
          `000${i}`,
          " Label ",
          "Equipment",
          "Hall",
          "2026-02-01",
          "1",
          ...Array(14).fill("value"),
        ].join(","),
      ).join("\n");
    const original = new Blob([csv]);
    const path = "/src/storage/sessions.ts";
    const {
      saveSession,
      loadSession,
      clearSession,
    }: typeof import("../src/storage/sessions") = await import(
      /* @vite-ignore */ path
    );
    const worker = new Worker("/src/worker/import.worker.ts", {
      type: "module",
    });
    const timings: Record<string, number> = {};
    const longTasks: number[] = [];
    const supported =
      PerformanceObserver.supportedEntryTypes.includes("longtask");
    const observer = supported
      ? new PerformanceObserver((list) =>
          longTasks.push(...list.getEntries().map((e) => e.duration)),
        )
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
    const identity = { sessionId: "envelope", revision: 0 };
    try {
      await new Promise((resolve) => setTimeout(resolve, 50));
      observer?.observe({ type: "longtask" });
      const imported = await time("importMs", () =>
        send({
          ...identity,
          requestId: "import",
          type: "IMPORT",
          file: original,
          options: { delimiter: ",", header: true },
        }),
      );
      const preview = await send({
        ...identity,
        requestId: "trim",
        type: "PREVIEW_TRIM",
        mapping,
        field: "label",
      });
      if (preview.type !== "repair_preview") throw new Error("Missing preview");
      await send({
        ...identity,
        requestId: "commit",
        type: "COMMIT_REPAIR",
        previewId: "trim",
      });
      await send({
        ...identity,
        revision: 1,
        requestId: "undo",
        type: "MOVE_HISTORY",
        mapping,
        direction: "undo",
      });
      const prepared = await time("prepareMs", () =>
        send({
          ...identity,
          revision: 2,
          requestId: "prepare",
          type: "PREPARE_SESSION",
          mapping,
        }),
      );
      if (prepared.type !== "session_prepared")
        throw new Error(JSON.stringify(prepared));
      await time("saveMs", () => saveSession(prepared.snapshot, true));
      const saved = await time("loadValidateMs", () => loadSession());
      if (saved.state !== "ready") throw new Error(saved.state);
      const bytesEqual = (await saved.snapshot.original.text()) === csv;
      const restored = await time("restoreMs", () =>
        send({
          ...identity,
          revision: 2,
          requestId: "restore",
          type: "RESTORE_SESSION",
          snapshot: saved.snapshot,
          replaceCurrent: true,
        }),
      );
      const redone = await time("redoMs", () =>
        send({
          ...identity,
          revision: 3,
          requestId: "redo",
          type: "MOVE_DESTINATION_HISTORY",
          direction: "redo",
        }),
      );
      const last = await send({
        ...identity,
        revision: 4,
        requestId: "last",
        type: "GET_ROWS",
        page: 1999,
      });
      await new Promise((resolve) => setTimeout(resolve, 50));
      longTasks.push(...(observer?.takeRecords().map((e) => e.duration) ?? []));
      return {
        count,
        bytes: original.size,
        columns: 20,
        timings,
        longTasks: supported ? longTasks : null,
        bytesEqual,
        cursor: saved.snapshot.cursor,
        historyLength: saved.snapshot.recipe.steps.length,
        importedTotal: imported.type === "imported" ? imported.total : null,
        restored:
          restored.type === "session_restored"
            ? {
                total: restored.total,
                stepCount: restored.stepCount,
                redoCount: restored.redoCount,
                valid: restored.result.valid,
              }
            : restored,
        redone:
          redone.type === "destination_recipe_committed"
            ? {
                stepCount: redone.stepCount,
                redoCount: redone.redoCount,
                valid: redone.result.valid,
              }
            : redone,
        lastRow: last.type === "page" ? last.rows.at(-1) : null,
      };
    } finally {
      observer?.disconnect();
      worker.terminate();
      await clearSession();
    }
  });
  expect(sample.bytesEqual).toBe(true);
  expect(sample.importedTotal).toBe(100_000);
  expect(sample.cursor).toBe(0);
  expect(sample.historyLength).toBe(1);
  expect(sample.restored).toEqual({
    total: 100_000,
    stepCount: 0,
    redoCount: 1,
    valid: 100_000,
  });
  expect(sample.redone).toEqual({ stepCount: 1, redoCount: 0, valid: 100_000 });
  expect(sample.lastRow).toMatchObject({
    rowId: "row:100000",
    cells: [
      "00099999",
      " Label ",
      "Equipment",
      "Hall",
      "2026-02-01",
      "1",
      ...Array(14).fill("value"),
    ],
  });
  expect(payloads).toEqual([]);
  await testInfo.attach("session-performance.json", {
    body: JSON.stringify(
      {
        browserName,
        userAgent: await page.evaluate(() => navigator.userAgent),
        sample,
      },
      null,
      2,
    ),
    contentType: "application/json",
  });
});
