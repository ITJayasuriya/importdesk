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
