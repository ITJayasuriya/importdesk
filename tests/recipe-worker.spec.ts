import { test, expect } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

test("real worker downloads and replays a recipe with bounded preview and conserved exports", async ({
  page,
}) => {
  const payloads: string[] = [];
  page.on("request", (request) => {
    if (request.postData() || !["GET", "HEAD"].includes(request.method()))
      payloads.push(request.url());
  });
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const worker = new Worker("/src/worker/import.worker.ts", {
      type: "module",
    });
    const identity = {
      requestId: "import",
      sessionId: "recipe-browser",
      revision: 0,
    };
    const mapping = {
      asset_id: 0,
      label: 1,
      category: 2,
      location: 3,
      inspection_date: 4,
      quantity: 5,
    };
    const send = (request: Request) =>
      new Promise<Reply>((resolve, reject) => {
        worker.onerror = () => reject(new Error("Worker failed"));
        worker.onmessage = (event: MessageEvent<Reply>) => {
          if (event.data.type !== "progress") resolve(event.data);
        };
        worker.postMessage(request);
      });
    const original = {
      ...identity,
      type: "IMPORT" as const,
      file: new Blob([
        "asset_id,label,category,location,inspection_date,quantity\n" +
          "0001,,x,Hall,01/02/2026,1\n".repeat(101),
      ]),
      options: { delimiter: "," as const, header: true },
    };
    try {
      await send(original);
      for (const [revision, request] of [
        [0, { type: "PREVIEW_FILL", field: "label", value: "A" }],
        [1, { type: "PREVIEW_DATE", format: "DD/MM/YYYY" }],
        [2, { type: "PREVIEW_DUPLICATE", retainedRowId: "row:101" }],
      ] as const) {
        await send({
          ...identity,
          revision,
          requestId: "step",
          mapping,
          ...request,
        });
        const committed = await send({
          ...identity,
          revision,
          requestId: "commit",
          type: "COMMIT_REPAIR",
          previewId: "step",
        });
        if (committed.type !== "repair_committed")
          throw new Error("Repair failed");
      }
      const downloaded = await send({
        ...identity,
        revision: 3,
        type: "DOWNLOAD_RECIPE",
        mapping,
      });
      if (downloaded.type !== "recipe_downloaded")
        throw new Error("Expected recipe");
      const recipe = JSON.parse(await downloaded.file.text());
      recipe.steps.push(
        { operation: "map-value", column: 1, from: "A", to: "  Spare  " },
        { operation: "trim", column: 1 },
        { operation: "set-cell", column: 5, rowId: "row:101", value: "9" },
      );
      const text = JSON.stringify(recipe);
      await send({ ...original, sessionId: "reopened" });
      const reopened = { ...identity, sessionId: "reopened" };
      const preview = await send({
        ...reopened,
        requestId: "replay",
        type: "PREVIEW_RECIPE",
        text,
      });
      const committed = await send({
        ...reopened,
        type: "COMMIT_REPAIR",
        previewId: "replay",
      });
      const exported = await send({
        ...reopened,
        revision: 1,
        type: "EXPORT",
        mapping,
        options: { mode: "raw", allowPartial: true },
      });
      if (exported.type !== "exported") throw new Error("Expected export");
      const source = await send({
        ...reopened,
        revision: 1,
        type: "GET_ROWS",
        page: 2,
      });
      return {
        preview,
        committed,
        source,
        receipt: exported.result.receipt,
        clean: await exported.result.clean.text(),
        report: await exported.result.rejected.text(),
        steps: JSON.parse(text).steps.length,
      };
    } finally {
      worker.terminate();
    }
  });
  expect(result.steps).toBe(6);
  expect(result.preview).toMatchObject({
    type: "recipe_preview",
    stepCount: 6,
    result: { total: 101, valid: 1, rejected: 100, excluded: 100 },
  });
  if (result.preview.type !== "recipe_preview")
    throw new Error("Expected preview");
  expect(result.preview.examples).toHaveLength(50);
  expect(result.committed).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    stepCount: 6,
  });
  expect(result.receipt).toMatchObject({
    total: 101,
    accepted: 1,
    rejected: 100,
    excluded: 100,
  });
  expect(result.clean).toContain('"0001","Spare","x","Hall","2026-02-01","9"');
  expect(result.report.match(/DUPLICATE_EXCLUDED/g)).toHaveLength(100);
  expect(result.source).toMatchObject({
    type: "page",
    rows: [
      { rowId: "row:101", cells: ["0001", "", "x", "Hall", "01/02/2026", "1"] },
    ],
  });
  expect(payloads).toEqual([]);
});
