import { test, expect } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

test("real worker returns local CSV Blobs with matching receipt and protected values", async ({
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
      sessionId: "export-test",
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
          "asset_id,label,category,location,inspection_date,quantity\n0001,=1,x,Hall,2026-02-01,-1\n0002,,x,Hall,01/02/2026,1",
        ]),
        options: { delimiter: ",", header: true },
      });
      const reply = await send({
        ...identity,
        requestId: "export",
        type: "EXPORT",
        mapping: {
          asset_id: 0,
          label: 1,
          category: 2,
          location: 3,
          inspection_date: 4,
          quantity: 5,
        },
        options: { mode: "spreadsheet", allowPartial: true },
      });
      if (reply.type !== "exported") throw new Error("Export failed");
      return {
        identity: {
          requestId: reply.requestId,
          sessionId: reply.sessionId,
          revision: reply.revision,
        },
        receipt: reply.result.receipt,
        clean: await reply.result.clean.text(),
        rejected: await reply.result.rejected.text(),
        bytes: reply.result.clean.size + reply.result.rejected.size,
      };
    } finally {
      worker.terminate();
    }
  });
  expect(result.identity).toEqual({
    requestId: "export",
    sessionId: "export-test",
    revision: 0,
  });
  expect(result.receipt).toMatchObject({
    total: 2,
    accepted: 1,
    rejected: 1,
    escapedCells: 2,
    mode: "spreadsheet",
  });
  expect(result.receipt.bytes).toBe(result.bytes);
  expect(result.receipt.snapshot).toMatchObject({
    version: 1,
    revision: 0,
    destination: {
      version: 1,
      id: "inventory-v1",
      fields: [
        { id: "asset_id", type: "string", required: true, unique: true },
        {},
        {},
        {},
        {},
        {},
      ],
    },
    recipe: {
      version: 1,
      schema: "inventory-v1",
      steps: [],
      mapping: { asset_id: 0, quantity: 5 },
    },
  });
  expect(result.receipt.snapshot.recipe.source.digest).toMatch(
    /^[a-f0-9]{64}$/,
  );
  expect(new Date(result.receipt.snapshot.exportedAt).toISOString()).toBe(
    result.receipt.snapshot.exportedAt,
  );
  expect(result.clean).toContain(
    '"0001","\'=1","x","Hall","2026-02-01","\'-1"',
  );
  expect(result.rejected).toContain(
    "label:REQUIRED_EMPTY;inspection_date:DATE_FORMAT",
  );
  expect(payloadRequests).toEqual([]);
});
