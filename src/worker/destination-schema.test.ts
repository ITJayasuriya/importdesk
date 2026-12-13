import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";

it("inspects exact declared schema mappings with bounded issues and rejects invalid contracts without installing changes", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const identity = { sessionId: "schema", requestId: "import", revision: 0 };
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([
      "serial,cost\n" +
        Array.from({ length: 1001 }, (_, i) => `000${i},bad`).join("\n"),
    ]),
    options: { delimiter: ",", header: true },
  });
  const schema = {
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
        id: "optional",
        label: "Optional",
        type: "string",
        required: false,
        unique: false,
      },
    ],
  };
  const request = {
    ...identity,
    requestId: "inspect",
    type: "INSPECT_DESTINATION_SCHEMA",
    text: JSON.stringify(schema),
    mapping: { serial: 0, cost: 1, optional: null },
    page: 20,
    filter: { field: "cost", code: null },
  };
  await handle(request);
  expect(replies.at(-1)).toMatchObject({
    type: "destination_schema_inspected",
    stepCount: 0,
    issues: {
      total: 1001,
      issues: [{ rowId: "row:1001", originalValue: "bad", rawValue: "bad" }],
    },
  });
  for (const change of [
    { text: "{}" },
    { revision: 1 },
    { sessionId: "stale" },
    { mapping: { serial: 0, cost: 0, optional: null } },
    { mapping: { serial: 0, cost: 1 } },
    { mapping: { serial: 0, cost: 1, optional: null, extra: 0 } },
    { filter: { field: "unknown", code: null } },
  ]) {
    await handle({ ...request, ...change });
    expect(replies.at(-1)?.type).toBe("error");
  }
  const pending = handle(request);
  await handle({ ...request, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "inspect" });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: expect.arrayContaining([
      expect.objectContaining({ cells: ["0000", "bad"] }),
    ]),
  });
});
