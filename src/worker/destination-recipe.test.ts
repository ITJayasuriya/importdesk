import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";
const identity = { sessionId: "destination", revision: 0, requestId: "import" };
async function setup() {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([
      "serial,cost,status\n" +
        Array.from({ length: 1001 }, (_, i) => `000${i},bad,ready`).join("\n"),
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
    source: { headers: ["serial", "cost", "status"], digest: "0".repeat(64) },
    mapping: { serial: 0, cost: 1, status: 2 },
    steps: [{ operation: "map-value", column: 2, from: "ready", to: "Ready" }],
  };
  const request = {
    ...identity,
    requestId: "inspect",
    type: "INSPECT_DESTINATION_RECIPE",
    text: JSON.stringify(recipe),
    page: 20,
    filter: { field: "cost", code: "DECIMAL_FORMAT" },
  };
  return { replies, handle, recipe, request };
}
it("inspects strict embedded rules and ordered repairs without modifying originals or creating an inventory commit", async () => {
  const { replies, handle, request, recipe } = await setup();
  await handle(request);
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_inspected",
    requestId: "inspect",
    revision: 0,
    destination: recipe.destination,
    mapping: recipe.mapping,
    stepCount: 1,
    issues: {
      total: 1001,
      byCode: { ENUM_VALUE: 0, DECIMAL_FORMAT: 1001 },
      issues: [{ rowId: "row:1001", originalValue: "bad", rawValue: "bad" }],
    },
  });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "inspect" });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: expect.arrayContaining([
      expect.objectContaining({
        rowId: "row:1",
        cells: ["0000", "bad", "ready"],
      }),
    ]),
  });
  await handle({
    ...request,
    page: 0,
    filter: { field: "status", code: null },
    text: JSON.stringify({ ...recipe, steps: [] }),
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_inspected",
    issues: { total: 1001 },
  });
});
it("rejects malformed contracts, field filters, stale revisions and source-bound edits", async () => {
  const { replies, handle, request, recipe } = await setup();
  for (const changes of [
    { revision: 1 },
    { sessionId: "obsolete" },
    { text: "{}" },
    {
      text: JSON.stringify({
        ...recipe,
        mapping: { ...recipe.mapping, extra: 0 },
      }),
    },
    {
      text: JSON.stringify({
        ...recipe,
        steps: [
          { operation: "set-cell", column: 1, rowId: "row:1", value: "1" },
        ],
      }),
    },
    { filter: { field: "asset_id", code: null } },
  ]) {
    await handle({ ...request, ...changes });
    expect(replies.at(-1)?.type).toBe("error");
  }
  const before = replies.length;
  for (const changes of [
    { page: 100000 },
    { page: -1 },
    { filter: { field: null, code: "bad" } },
    { text: "x".repeat(4 * 1024 * 1024 + 1) },
  ])
    await handle({ ...request, ...changes });
  expect(replies).toHaveLength(before + 4);
  expect(
    replies
      .slice(before)
      .every((reply) => reply.type === "error" && reply.code === "REQUEST"),
  ).toBe(true);
});
it("suppresses obsolete inspection replies after cancellation, supersession and source replacement", async () => {
  const { replies, handle, request } = await setup();
  let pending = handle(request);
  await handle({ ...request, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  // Reach validation's cooperative yield, beyond ordered replay's initial yield.
  pending = handle(request);
  await new Promise((resolve) => setTimeout(resolve, 2));
  await handle({ ...request, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  pending = handle(request);
  await handle({ ...identity, requestId: "page", type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.at(-1)?.type).toBe("page");
  pending = handle(request);
  await handle({
    ...identity,
    sessionId: "replacement",
    type: "IMPORT",
    file: new Blob(["serial\n0001"]),
    options: { delimiter: ",", header: true },
  });
  await pending;
  expect(replies.at(-1)).toMatchObject({
    type: "imported",
    sessionId: "replacement",
  });
  expect(
    replies.some((reply) => reply.type === "destination_recipe_inspected"),
  ).toBe(false);
});

it("attributes each excluded row to the unique field explicitly reviewed in its ordered step", async () => {
  const { parseCsv } = await import("../domain/csv");
  const { sourceDigest } = await import("../domain/recipe");
  const { replies, handle, request, recipe } = await setup();
  const csv = "serial,cost,status\n0001,1,a\n0001,2,b\n0003,3,b";
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([csv]),
    options: { delimiter: ",", header: true },
  });
  const source = await parseCsv(new Blob([csv]), {
    delimiter: ",",
    header: true,
  });
  const text = JSON.stringify({
    ...recipe,
    destination: {
      ...recipe.destination,
      fields: recipe.destination.fields.map((field) =>
        field.id === "status"
          ? { ...field, type: "string", values: undefined, unique: true }
          : field,
      ),
    },
    source: { headers: source.headers, digest: await sourceDigest(source) },
    steps: [
      { column: 0, retainedRowId: "row:2", excludedRowIds: ["row:1"] },
      { column: 2, retainedRowId: "row:3", excludedRowIds: ["row:2"] },
    ],
  });
  await handle({
    ...request,
    text,
    page: 0,
    filter: { field: null, code: "DUPLICATE_EXCLUDED" },
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_inspected",
    issues: {
      total: 2,
      issues: [
        {
          rowId: "row:1",
          field: "serial",
          rawValue: "0001",
          originalValue: "0001",
        },
        { rowId: "row:2", field: "status", rawValue: "b", originalValue: "b" },
      ],
    },
  });
});

it("atomically commits explicit custom recipes, preserves originals and revalidates history", async () => {
  const { handle, replies, recipe } = await setup();
  const preview = {
    ...identity,
    requestId: "preview",
    type: "PREVIEW_DESTINATION_RECIPE",
    text: JSON.stringify(recipe),
  };
  const commit = {
    ...identity,
    requestId: "commit",
    type: "COMMIT_DESTINATION_RECIPE",
    previewId: "preview",
    replaceCurrent: true,
  };
  await handle(preview);
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_preview",
    stepCount: 1,
    result: { total: 1001, issueCount: 1001 },
    examples: [
      {
        original: { cells: ["0000", "bad", "ready"] },
        repaired: { cells: ["0000", "bad", "Ready"] },
      },
      ...Array.from({ length: 49 }, () => ({})),
    ],
  });
  await handle({ ...commit, replaceCurrent: false });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("Confirm replacing"),
  });
  await handle(commit);
  expect(replies.at(-1)?.type).toBe("error");
  await handle(preview);
  await handle(commit);
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_committed",
    destination: recipe.destination,
    mapping: recipe.mapping,
    newRevision: 1,
    stepCount: 1,
    redoCount: 0,
    result: { total: 1001, issueCount: 1001 },
  });
  for (const [revision, direction, count, issues] of [
    [1, "undo", 0, 2002],
    [2, "redo", 1, 1001],
  ] as const) {
    await handle({
      ...identity,
      revision,
      type: "MOVE_DESTINATION_HISTORY",
      direction,
    });
    expect(replies.at(-1)).toMatchObject({
      type: "destination_recipe_committed",
      destination: recipe.destination,
      mapping: recipe.mapping,
      newRevision: revision + 1,
      stepCount: count,
      redoCount: 1 - count,
      result: { issueCount: issues },
    });
  }
  await handle({
    ...identity,
    revision: 3,
    type: "MOVE_DESTINATION_HISTORY",
    direction: "redo",
  });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, revision: 3, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: expect.arrayContaining([
      expect.objectContaining({ cells: ["0000", "bad", "ready"] }),
    ]),
  });
  await handle({
    ...identity,
    revision: 3,
    type: "PREVIEW_RECIPE",
    text: "{}",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("custom destination"),
  });
  await handle({ ...commit, revision: 0 });
  expect(replies.at(-1)?.type).toBe("error");
});
it("never publishes cancelled or superseded custom commits/history and resets them on import", async () => {
  const { handle, replies, recipe } = await setup();
  const preview = {
    ...identity,
    requestId: "preview",
    type: "PREVIEW_DESTINATION_RECIPE",
    text: JSON.stringify(recipe),
  };
  const commit = {
    ...identity,
    requestId: "commit",
    type: "COMMIT_DESTINATION_RECIPE",
    previewId: "preview",
    replaceCurrent: true,
  };
  await handle(preview);
  let pending = handle(commit);
  await handle({ ...identity, requestId: "commit", type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  await handle(preview);
  pending = handle(commit);
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.at(-1)?.type).toBe("page");
  await handle(preview);
  await handle(commit);
  pending = handle({
    ...identity,
    revision: 1,
    requestId: "undo",
    type: "MOVE_DESTINATION_HISTORY",
    direction: "undo",
  });
  await handle({ ...identity, revision: 1, requestId: "undo", type: "CANCEL" });
  await pending;
  await handle({
    ...identity,
    revision: 1,
    type: "MOVE_DESTINATION_HISTORY",
    direction: "undo",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 2,
    stepCount: 0,
    redoCount: 1,
  });
  await handle({
    ...identity,
    sessionId: "replacement",
    type: "IMPORT",
    file: new Blob(["serial\n0001"]),
    options: { delimiter: ",", header: true },
  });
  await handle({
    ...identity,
    sessionId: "replacement",
    type: "MOVE_DESTINATION_HISTORY",
    direction: "redo",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: "No custom destination recipe is active.",
  });
});

it("exports the active schema and recipe prefix with safe values, row conservation and replayable receipts", async () => {
  const { handle, replies, recipe } = await setup();
  const command = (type: string, revision = 1) => ({
    ...identity,
    type,
    revision,
  });
  await handle({
    ...identity,
    type: "PREVIEW_DESTINATION_RECIPE",
    text: JSON.stringify(recipe),
  });
  await handle({
    ...identity,
    type: "COMMIT_DESTINATION_RECIPE",
    previewId: "import",
    replaceCurrent: true,
  });
  await handle({
    ...command("EXPORT_DESTINATION"),
    options: { mode: "raw", allowPartial: false },
  });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("Blocking issues"),
  });
  await handle({
    ...command("EXPORT_DESTINATION"),
    options: { mode: "raw", allowPartial: true },
  });
  const exported = replies.at(-1);
  if (exported?.type !== "destination_exported")
    throw new Error("Expected custom export");
  expect(exported.result.receipt).toMatchObject({
    total: 1001,
    accepted: 0,
    rejected: 1001,
    issueCount: 1001,
    snapshot: {
      revision: 1,
      destination: recipe.destination,
      recipe: { version: 2, steps: recipe.steps },
    },
  });
  expect(await exported.result.clean.text()).toBe(
    '"serial","cost","status"\r\n',
  );
  expect(await exported.result.rejected.text()).toContain(
    "cost:DECIMAL_FORMAT",
  );
  await handle({
    ...command("GET_DESTINATION_ISSUES"),
    page: 0,
    filter: { field: "status", code: null },
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_issues",
    result: { total: 0 },
  });
  await handle({ ...command("MOVE_DESTINATION_HISTORY"), direction: "undo" });
  await handle(command("DOWNLOAD_DESTINATION_RECIPE", 2));
  const downloaded = replies.at(-1);
  if (downloaded?.type !== "destination_recipe_downloaded")
    throw new Error("Expected custom recipe");
  expect(JSON.parse(await downloaded.file.text())).toMatchObject({
    version: 2,
    steps: [],
    destination: recipe.destination,
  });
  await handle({
    ...command("PREVIEW_DESTINATION_RECIPE", 2),
    text: JSON.stringify(exported.result.receipt.snapshot.recipe),
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_preview",
    stepCount: 1,
    result: { issueCount: 1001 },
  });
  // Inspection/download consumes the preview; a stale commit cannot replace the cursor.
  await handle(command("DOWNLOAD_DESTINATION_RECIPE", 2));
  await handle({
    ...command("COMMIT_DESTINATION_RECIPE", 2),
    previewId: "import",
    replaceCurrent: true,
  });
  expect(replies.at(-1)?.type).toBe("error");
});
it("cancels custom exports and rejects missing/custom-stale session commands", async () => {
  const { handle, replies, recipe } = await setup();
  await handle({
    ...identity,
    type: "EXPORT_DESTINATION",
    options: { mode: "raw", allowPartial: true },
  });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({
    ...identity,
    type: "PREVIEW_DESTINATION_RECIPE",
    text: JSON.stringify(recipe),
  });
  await handle({
    ...identity,
    type: "COMMIT_DESTINATION_RECIPE",
    previewId: "import",
    replaceCurrent: true,
  });
  const exporting = {
    ...identity,
    revision: 1,
    requestId: "export",
    type: "EXPORT_DESTINATION",
    options: { mode: "raw", allowPartial: true },
  };
  const pending = handle(exporting);
  await handle({
    ...identity,
    revision: 1,
    requestId: "export",
    type: "CANCEL",
  });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  await handle({ ...exporting, revision: 0 });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({
    ...identity,
    revision: 1,
    type: "DOWNLOAD_DESTINATION_RECIPE",
  });
  expect(replies.at(-1)?.type).toBe("destination_recipe_downloaded");
});

it("keeps multi-key duplicate export provenance through undo and receipt replay", async () => {
  const { parseCsv } = await import("../domain/csv");
  const { sourceDigest } = await import("../domain/recipe");
  const { handle, replies, recipe } = await setup();
  const csv = "serial,cost,status\n0001,1,a\n0001,2,b\n0003,3,b";
  const source = await parseCsv(new Blob([csv]), {
    delimiter: ",",
    header: true,
  });
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([csv]),
    options: { delimiter: ",", header: true },
  });
  const custom = {
    ...recipe,
    destination: {
      ...recipe.destination,
      fields: recipe.destination.fields.map((field) =>
        field.id === "status"
          ? { ...field, type: "string", values: undefined, unique: true }
          : field,
      ),
    },
    source: { headers: source.headers, digest: await sourceDigest(source) },
    steps: [
      { column: 0, retainedRowId: "row:2", excludedRowIds: ["row:1"] },
      { column: 2, retainedRowId: "row:3", excludedRowIds: ["row:2"] },
    ],
  };
  const apply = async (revision: number, text: string) => {
    await handle({
      ...identity,
      revision,
      type: "PREVIEW_DESTINATION_RECIPE",
      text,
    });
    expect(replies.at(-1)?.type).toBe("destination_recipe_preview");
    await handle({
      ...identity,
      revision,
      type: "COMMIT_DESTINATION_RECIPE",
      previewId: "import",
      replaceCurrent: true,
    });
    expect(replies.at(-1)?.type).toBe("destination_recipe_committed");
  };
  const download = async (revision: number) => {
    await handle({
      ...identity,
      revision,
      type: "EXPORT_DESTINATION",
      options: { mode: "raw", allowPartial: true },
    });
    const reply = replies.at(-1);
    if (reply?.type !== "destination_exported")
      throw new Error("Expected export");
    return reply.result;
  };
  await apply(0, JSON.stringify(custom));
  const first = await download(1);
  expect(first.receipt).toMatchObject({
    total: 3,
    accepted: 1,
    rejected: 2,
    excluded: 2,
  });
  const rejected = await first.rejected.text();
  expect(rejected).toContain("serial:DUPLICATE_EXCLUDED");
  expect(rejected).toContain("status:DUPLICATE_EXCLUDED");
  await handle({
    ...identity,
    revision: 1,
    type: "MOVE_DESTINATION_HISTORY",
    direction: "undo",
  });
  const undone = await download(2);
  expect(undone.receipt).toMatchObject({
    total: 3,
    accepted: 0,
    rejected: 3,
    excluded: 1,
    snapshot: { recipe: { steps: [custom.steps[0]] } },
  });
  expect(await undone.rejected.text()).toContain("status:DUPLICATE_ID");
  await apply(2, JSON.stringify(first.receipt.snapshot.recipe));
  const replayed = await download(3);
  expect(await replayed.clean.text()).toBe(await first.clean.text());
  expect(await replayed.rejected.text()).toBe(rejected);
});
