import { expect, test } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

test("real worker inspects embedded destination repairs locally without installing them", async ({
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
      sessionId: "destination",
      revision: 0,
      requestId: "import",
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
          "serial,cost,status\n" +
            Array.from(
              { length: 101 },
              (_, i) => `000${i},1.234567890123456789,ready`,
            ).join("\n"),
        ]),
        options: { delimiter: ",", header: true },
      });
      const recipe = {
        version: 2,
        destination: {
          version: 1,
          id: "parts",
          label: "Parts",
          fields: [
            {
              id: "serial",
              label: "Serial",
              type: "string",
              required: true,
              unique: true,
            },
            {
              id: "cost",
              label: "Cost",
              type: "decimal",
              required: true,
              unique: false,
            },
            {
              id: "status",
              label: "Status",
              type: "enum",
              values: ["Ready"],
              required: true,
              unique: false,
            },
          ],
        },
        source: {
          headers: ["serial", "cost", "status"],
          digest: "0".repeat(64),
        },
        mapping: { serial: 0, cost: 1, status: 2 },
        steps: [],
      };
      const command = {
        ...identity,
        type: "INSPECT_DESTINATION_RECIPE" as const,
        text: JSON.stringify(recipe),
        page: 1,
        filter: { field: "status", code: null },
      };
      const before = await send(command);
      const after = await send({
        ...command,
        text: JSON.stringify({
          ...recipe,
          steps: [
            { operation: "map-value", column: 2, from: "ready", to: "Ready" },
          ],
        }),
      });
      const commit = await send({
        ...identity,
        type: "COMMIT_REPAIR",
        previewId: "import",
      });
      const original = await send({ ...identity, type: "GET_ROWS", page: 2 });
      return { before, after, commit, original };
    } finally {
      worker.terminate();
    }
  });
  expect(result.before).toMatchObject({
    type: "destination_recipe_inspected",
    issues: { total: 101, byCode: { ENUM_VALUE: 101 } },
  });
  if (result.before.type !== "destination_recipe_inspected")
    throw new Error("Expected destination inspection");
  expect(result.before.issues.issues).toHaveLength(50);
  expect(result.before.issues.issues[0]).toMatchObject({
    rowId: "row:51",
    originalValue: "ready",
  });
  expect(result.after).toMatchObject({
    type: "destination_recipe_inspected",
    stepCount: 1,
    issues: {
      total: 0,
      issues: [],
      byCode: { ENUM_VALUE: 0, DECIMAL_FORMAT: 0 },
    },
  });
  expect(result.commit.type).toBe("error");
  expect(result.original).toMatchObject({
    type: "page",
    rows: [
      { rowId: "row:101", cells: ["000100", "1.234567890123456789", "ready"] },
    ],
  });
  expect(payloads).toEqual([]);
});

test("real worker commits custom history and roundtrips schema-bound safe exports", async ({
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
    const id = { sessionId: "custom-export", revision: 0, requestId: "job" };
    const send = (request: Request) =>
      new Promise<Reply>((resolve, reject) => {
        worker.onerror = () => reject(new Error("Worker failed"));
        worker.onmessage = (event: MessageEvent<Reply>) => {
          if (event.data.type !== "progress") resolve(event.data);
        };
        worker.postMessage(request);
      });
    try {
      const csv =
        "serial,cost,note,status\n0001,1.234567890123456789,=1,ready\n0002,2.00,plain,ready\n0003,bad,plain,ready";
      await send({
        ...id,
        type: "IMPORT",
        file: new Blob([csv]),
        options: { delimiter: ",", header: true },
      });
      const recipe = {
        version: 2,
        destination: {
          version: 1,
          id: "parts",
          label: "Parts",
          fields: [
            {
              id: "serial",
              label: "Serial",
              type: "string",
              required: true,
              unique: true,
            },
            {
              id: "cost",
              label: "Cost",
              type: "decimal",
              required: true,
              unique: false,
            },
            {
              id: "note",
              label: "Note",
              type: "string",
              required: false,
              unique: false,
            },
            {
              id: "status",
              label: "Status",
              type: "enum",
              values: ["Ready"],
              required: true,
              unique: false,
            },
          ],
        },
        source: {
          headers: ["serial", "cost", "note", "status"],
          digest: "0".repeat(64),
        },
        mapping: { serial: 0, cost: 1, note: 2, status: 3 },
        steps: [
          { operation: "map-value", column: 3, from: "ready", to: "Ready" },
        ],
      };
      const preview = await send({
        ...id,
        type: "PREVIEW_DESTINATION_RECIPE",
        text: JSON.stringify(recipe),
      });
      const committed = await send({
        ...id,
        type: "COMMIT_DESTINATION_RECIPE",
        previewId: "job",
        replaceCurrent: true,
      });
      const blocked = await send({
        ...id,
        revision: 1,
        type: "EXPORT_DESTINATION",
        options: { mode: "raw", allowPartial: false },
      });
      const exported = await send({
        ...id,
        revision: 1,
        type: "EXPORT_DESTINATION",
        options: { mode: "spreadsheet", allowPartial: true },
      });
      if (exported.type !== "destination_exported")
        throw new Error("Expected custom export");
      const clean = await exported.result.clean.text();
      const rejected = await exported.result.rejected.text();
      const undo = await send({
        ...id,
        revision: 1,
        type: "MOVE_DESTINATION_HISTORY",
        direction: "undo",
      });
      const download = await send({
        ...id,
        revision: 2,
        type: "DOWNLOAD_DESTINATION_RECIPE",
      });
      if (download.type !== "destination_recipe_downloaded")
        throw new Error("Expected custom recipe");
      const inactive = JSON.parse(await download.file.text()) as {
        steps: unknown[];
      };
      await send({
        ...id,
        revision: 2,
        type: "PREVIEW_DESTINATION_RECIPE",
        text: JSON.stringify(exported.result.receipt.snapshot.recipe),
      });
      const replayed = await send({
        ...id,
        revision: 2,
        type: "COMMIT_DESTINATION_RECIPE",
        previewId: "job",
        replaceCurrent: true,
      });
      const second = await send({
        ...id,
        revision: 3,
        type: "EXPORT_DESTINATION",
        options: { mode: "spreadsheet", allowPartial: true },
      });
      if (second.type !== "destination_exported")
        throw new Error("Expected replay export");
      const original = await send({
        ...id,
        revision: 3,
        type: "GET_ROWS",
        page: 0,
      });
      const issues = await send({
        ...id,
        revision: 3,
        type: "GET_DESTINATION_ISSUES",
        page: 0,
        filter: { field: null, code: null },
      });
      return {
        preview,
        committed,
        blocked,
        receipt: exported.result.receipt,
        clean,
        rejected,
        undo,
        inactive,
        replayed,
        secondClean: await second.result.clean.text(),
        secondRejected: await second.result.rejected.text(),
        original,
        issues,
        bytes: exported.result.clean.size + exported.result.rejected.size,
      };
    } finally {
      worker.terminate();
    }
  });
  expect(result.preview).toMatchObject({
    type: "destination_recipe_preview",
    stepCount: 1,
    result: { total: 3, valid: 2, rejected: 1 },
  });
  expect(result.committed).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 1,
    redoCount: 0,
  });
  expect(result.blocked.type).toBe("error");
  expect(result.receipt).toMatchObject({
    total: 3,
    accepted: 2,
    rejected: 1,
    escapedCells: 1,
    snapshot: {
      revision: 1,
      destination: { id: "parts" },
      recipe: { version: 2 },
    },
  });
  expect(result.receipt.bytes).toBe(result.bytes);
  expect(result.receipt.accepted + result.receipt.rejected).toBe(
    result.receipt.total,
  );
  expect(result.clean).toContain(
    '"0001","1.234567890123456789","\'=1","Ready"',
  );
  expect(result.rejected).toContain("cost:DECIMAL_FORMAT");
  expect(result.undo).toMatchObject({
    type: "destination_recipe_committed",
    stepCount: 0,
    redoCount: 1,
    result: { valid: 0, rejected: 3 },
  });
  expect(result.inactive.steps).toEqual([]);
  expect(result.replayed).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 3,
  });
  expect(result.secondClean).toBe(result.clean);
  expect(result.secondRejected).toBe(result.rejected);
  expect(result.original).toMatchObject({
    type: "page",
    rows: [{ cells: ["0001", "1.234567890123456789", "=1", "ready"] }, {}, {}],
  });
  expect(result.issues).toMatchObject({
    type: "destination_issues",
    result: {
      total: 1,
      issues: [{ field: "cost", rowId: "row:3", originalValue: "bad" }],
    },
  });
  expect(payloads).toEqual([]);
});
