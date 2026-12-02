import { test, expect } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

test("real worker pages every duplicate member without altering source", async ({
  page,
}) => {
  const payloadRequests: string[] = [];
  page.on("request", (request) => {
    if (request.postData() || !["GET", "HEAD"].includes(request.method()))
      payloadRequests.push(request.url());
  });
  await page.goto("/");
  const result = await page.evaluate(async () => {
    const worker = new Worker("/src/worker/import.worker.ts", {
      type: "module",
    });
    const identity = {
      requestId: "import",
      sessionId: "duplicates-test",
      revision: 0,
    };
    const send = (request: Request) =>
      new Promise<Reply>((resolve, reject) => {
        worker.onerror = () => reject(new Error("Worker failed"));
        worker.onmessage = (event: MessageEvent<Reply>) => {
          if (event.data.type !== "progress") resolve(event.data);
        };
        worker.postMessage(request);
      });
    try {
      await send({
        ...identity,
        type: "IMPORT",
        file: new Blob([
          "asset_id,label,category,location,inspection_date,quantity\n" +
            "0001,A,x,Hall,2026-02-01,1\n".repeat(101) +
            "1,B,x,Hall,2026-02-01,1",
        ]),
        options: { delimiter: ",", header: true },
      });
      const pages = [];
      for (const page of [0, 1, 2]) {
        const reply = await send({
          ...identity,
          requestId: `duplicates:${page}`,
          type: "GET_DUPLICATES",
          mapping: {
            asset_id: 0,
            label: 1,
            category: 2,
            location: 3,
            inspection_date: 4,
            quantity: 5,
          },
          page,
        });
        if (reply.type !== "duplicates")
          throw new Error("Duplicate query failed");
        pages.push(reply);
      }
      const source = await send({
        ...identity,
        requestId: "originals",
        type: "GET_ROWS",
        page: 2,
      });
      const mapping = {
        asset_id: 0,
        label: 1,
        category: 2,
        location: 3,
        inspection_date: 4,
        quantity: 5,
      };
      const preview = await send({
        ...identity,
        requestId: "choice",
        type: "PREVIEW_DUPLICATE",
        mapping,
        retainedRowId: "row:101",
      });
      const committed = await send({
        ...identity,
        requestId: "commit",
        type: "COMMIT_REPAIR",
        previewId: "choice",
      });
      const exported = await send({
        ...identity,
        revision: 1,
        requestId: "export",
        type: "EXPORT",
        mapping,
        options: { mode: "raw", allowPartial: true },
      });
      if (exported.type !== "exported") throw new Error("Expected export");
      const after = await send({
        ...identity,
        revision: 1,
        requestId: "after",
        type: "GET_DUPLICATES",
        mapping,
        page: 0,
      });
      return {
        pages,
        source,
        preview,
        committed,
        receipt: exported.result.receipt,
        report: await exported.result.rejected.text(),
        after,
      };
    } finally {
      worker.terminate();
    }
  });
  expect(result.pages.map((p) => p.result.rows.length)).toEqual([50, 50, 1]);
  expect(
    result.pages.every(
      (p) =>
        p.revision === 0 && p.result.total === 101 && p.result.groups === 1,
    ),
  ).toBe(true);
  expect(
    new Set(result.pages.flatMap((p) => p.result.rows.map((r) => r.rowId)))
      .size,
  ).toBe(101);
  expect(result.pages[2]?.result.rows[0]).toMatchObject({
    rowId: "row:101",
    sourceLine: 102,
    cells: ["0001", "A", "x", "Hall", "2026-02-01", "1"],
  });
  expect(result.source).toMatchObject({
    type: "page",
    rows: [
      {
        rowId: "row:101",
        cells: ["0001", "A", "x", "Hall", "2026-02-01", "1"],
      },
      { rowId: "row:102", cells: ["1", "B", "x", "Hall", "2026-02-01", "1"] },
    ],
  });
  expect(result.preview).toMatchObject({
    type: "duplicate_preview",
    preview: { affected: 100, retained: { rowId: "row:101" } },
  });
  expect(result.committed).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    result: { total: 102, valid: 2, rejected: 100, excluded: 100 },
  });
  expect(result.receipt).toMatchObject({
    total: 102,
    accepted: 2,
    rejected: 100,
    excluded: 100,
  });
  expect(result.report.match(/DUPLICATE_EXCLUDED/g)).toHaveLength(100);
  expect(result.after).toMatchObject({
    type: "duplicates",
    result: { total: 0 },
  });
  expect(payloadRequests).toEqual([]);
});
