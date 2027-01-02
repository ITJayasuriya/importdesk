import { expect, it } from "vitest";
import { readDestinationSchema } from "../domain/destination-schema";
import { readRecipe, replayRecipe, sourceDigest } from "../domain/recipe";
import { parseCsv } from "../domain/csv";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";
const identity = { requestId: "import", sessionId: "recipe", revision: 0 };
const mapping = {
  asset_id: 0,
  label: 1,
  category: 2,
  location: 3,
  inspection_date: 4,
  quantity: 5,
};
const csv =
  "asset_id,label,category,location,inspection_date,quantity\n0001,,x,x,01/02/2026,1\n0001,B,x,x,2026-02-01,1\n1,C,x,x,2026-02-01,1";
async function setup() {
  const replies: Reply[] = [];
  const handle = createHandler((r) => replies.push(r));
  const imported = {
    ...identity,
    type: "IMPORT",
    file: new Blob([csv]),
    options: { delimiter: ",", header: true },
  };
  await handle(imported);
  await handle({ ...identity, type: "DOWNLOAD_RECIPE", mapping });
  const reply = replies.at(-1);
  if (reply?.type !== "recipe_downloaded")
    throw new Error("Expected recipe download");
  const empty = JSON.parse(await reply.file.text());
  const text = JSON.stringify({
    ...empty,
    steps: [
      { column: 1, value: "A" },
      { column: 4, format: "DD/MM/YYYY" },
      { column: 0, retainedRowId: "row:1", excludedRowIds: ["row:2"] },
    ],
  });
  const preview = {
    ...identity,
    requestId: "preview",
    type: "PREVIEW_RECIPE",
    text,
  };
  const commit = {
    ...identity,
    requestId: "apply",
    type: "COMMIT_REPAIR",
    previewId: "preview",
  };
  return { replies, handle, imported, empty, text, preview, commit };
}
it("previews a whole recipe without mutation and atomically replaces steps after single-use confirmation", async () => {
  const { replies, handle, preview, commit, empty } = await setup();
  await handle(preview);
  expect(replies.at(-1)).toMatchObject({
    type: "recipe_preview",
    stepCount: 3,
    result: { total: 3, valid: 2, rejected: 1, excluded: 1 },
    examples: [
      {
        original: { cells: ["0001", "", "x", "x", "01/02/2026", "1"] },
        repaired: { cells: ["0001", "A", "x", "x", "2026-02-01", "1"] },
        excluded: false,
      },
      { excluded: true },
      { excluded: false },
    ],
  });
  await handle(commit);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    stepCount: 3,
  });
  await handle(commit);
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, revision: 1, type: "DOWNLOAD_RECIPE", mapping });
  const downloaded = replies.at(-1);
  if (downloaded?.type !== "recipe_downloaded")
    throw new Error("Expected recipe");
  expect(JSON.parse(await downloaded.file.text()).steps).toHaveLength(3);
  await handle({ ...preview, revision: 1, text: JSON.stringify(empty) });
  await handle({ ...commit, revision: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 2,
    stepCount: 0,
    result: { total: 3, rejected: 2, excluded: 0 },
  });
  await handle({ ...identity, revision: 2, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{ cells: ["0001", "", "x", "x", "01/02/2026", "1"] }, {}, {}],
  });
});
it("rejects bad or stale recipes and suppresses cancelled, superseded and replaced jobs", async () => {
  const { replies, handle, preview, commit, imported, empty } = await setup();
  for (const changes of [
    { text: "{}" },
    { text: JSON.stringify({ ...empty, version: 7 }) },
    { revision: 5 },
    { sessionId: "wrong" },
  ]) {
    await handle({ ...preview, ...changes });
    expect(replies.at(-1)?.type).toBe("error");
  }
  await handle(preview);
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  await handle(commit);
  expect(replies.at(-1)?.type).toBe("error");
  let pending = handle(preview);
  await handle({ ...preview, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  pending = handle(preview);
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.at(-1)?.type).toBe("page");
  await handle(preview);
  pending = handle(commit);
  await handle({ ...commit, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  pending = handle(preview);
  await handle({ ...imported, sessionId: "replacement" });
  await pending;
  expect(replies.at(-1)).toMatchObject({
    type: "imported",
    sessionId: "replacement",
  });
  await handle({ ...commit, sessionId: "replacement" });
  expect(replies.at(-1)?.type).toBe("error");
  expect(replies.some((r) => r.type === "repair_committed")).toBe(false);
});

it("suppresses cancelled and superseded downloads while large source serialization yields", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([
      "asset_id,label,category,location,inspection_date,quantity\n" +
        Array.from(
          { length: 2001 },
          (_, i) => `000${i},Label,gear,Hall,2026-02-01,1`,
        ).join("\n"),
    ]),
    options: { delimiter: ",", header: true },
  });
  const download = {
    ...identity,
    requestId: "download",
    type: "DOWNLOAD_RECIPE",
    mapping,
  };
  let pending = handle(download);
  await new Promise((resolve) => setTimeout(resolve, 0));
  await handle({ ...download, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)).toMatchObject({
    type: "cancelled",
    requestId: "download",
  });
  pending = handle(download);
  await handle({ ...identity, requestId: "page", type: "GET_ROWS", page: 40 });
  await pending;
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [
      {
        rowId: "row:2001",
        cells: ["0002000", "Label", "gear", "Hall", "2026-02-01", "1"],
      },
    ],
  });
  expect(
    replies.some(
      (reply) => reply.type === "recipe_downloaded" || reply.type === "error",
    ),
  ).toBe(false);
});

it("applies explicit transforms through atomic recipe history and revalidates exports", async () => {
  const { replies, handle, empty, preview, commit } = await setup();
  const steps = [
    { operation: "set-cell", column: 1, rowId: "row:1", value: "  Spare  " },
    { operation: "trim", column: 1 },
    { operation: "map-value", column: 2, from: "x", to: "Equipment" },
    { operation: "set-cell", column: 0, rowId: "row:2", value: "0002" },
    { column: 4, format: "DD/MM/YYYY" },
  ];
  await handle({ ...preview, text: JSON.stringify({ ...empty, steps }) });
  expect(replies.at(-1)).toMatchObject({
    type: "recipe_preview",
    result: { total: 3, valid: 3, rejected: 0 },
    examples: [
      {
        repaired: {
          cells: ["0001", "Spare", "Equipment", "x", "2026-02-01", "1"],
        },
      },
      {},
      {},
    ],
  });
  await handle(commit);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
  });
  await handle({
    ...identity,
    revision: 1,
    type: "MOVE_HISTORY",
    mapping,
    direction: "undo",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 2,
    result: { rejected: 1 },
  });
  await handle({
    ...identity,
    revision: 2,
    type: "MOVE_HISTORY",
    mapping,
    direction: "redo",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 3,
    result: { rejected: 0 },
  });
  await handle({ ...identity, revision: 3, type: "DOWNLOAD_RECIPE", mapping });
  const downloaded = replies.at(-1);
  if (downloaded?.type !== "recipe_downloaded")
    throw new Error("Expected recipe");
  expect(JSON.parse(await downloaded.file.text()).steps).toEqual(steps);
  await handle({
    ...identity,
    revision: 3,
    type: "EXPORT",
    mapping,
    options: { mode: "raw", allowPartial: false },
  });
  const exported = replies.at(-1);
  if (exported?.type !== "exported") throw new Error("Expected export");
  expect(exported.result.receipt).toMatchObject({
    total: 3,
    accepted: 3,
    rejected: 0,
  });
  const snapshot = exported.result.receipt.snapshot;
  expect(snapshot).toMatchObject({
    version: 1,
    revision: 3,
    recipe: { steps, mapping },
  });
  expect(new Date(snapshot.exportedAt).toISOString()).toBe(snapshot.exportedAt);
  expect(readDestinationSchema(JSON.stringify(snapshot.destination))).toEqual(
    snapshot.destination,
  );
  const original = await parseCsv(new Blob([csv]), {
    delimiter: ",",
    header: true,
  });
  expect(snapshot.recipe.source.digest).toBe(await sourceDigest(original));
  expect(
    await replayRecipe(
      readRecipe(JSON.stringify(snapshot.recipe)),
      original,
      () => false,
    ),
  ).toEqual(steps);
  expect(await exported.result.clean.text()).toContain(
    '"0001","Spare","Equipment"',
  );
  await handle({ ...identity, revision: 3, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [
      { cells: ["0001", "", "x", "x", "01/02/2026", "1"] },
      { cells: ["0001", "B", "x", "x", "2026-02-01", "1"] },
      {},
    ],
  });
});

it("receipts include only the active history and remain tied to their original revision", async () => {
  const { replies, handle, preview, commit, empty } = await setup();
  await handle(preview);
  await handle(commit);
  const command = {
    ...identity,
    type: "EXPORT",
    mapping,
    options: { mode: "raw", allowPartial: true },
  };
  await handle({ ...command, revision: 1 });
  const first = replies.at(-1);
  if (first?.type !== "exported") throw new Error("Expected export");
  const snapshot = structuredClone(first.result.receipt.snapshot);
  await handle({
    ...identity,
    revision: 1,
    type: "MOVE_HISTORY",
    mapping,
    direction: "undo",
  });
  await handle({ ...command, revision: 2 });
  const undone = replies.at(-1);
  if (undone?.type !== "exported")
    throw new Error("Expected export after undo");
  expect(undone.result.receipt.snapshot.recipe.steps).toHaveLength(2);
  expect(undone.result.receipt.snapshot.recipe.source).toEqual(empty.source);
  expect(undone.result.receipt.snapshot.revision).toBe(2);
  expect(first.result.receipt.snapshot).toEqual(snapshot);
  expect(snapshot.recipe.steps).toHaveLength(3);
  await handle({ ...command, revision: 1 });
  expect(replies.at(-1)?.type).toBe("error");
});

it.each([0, 1])(
  "can explicitly replace an unchanged active recipe while discarding redo from cursor %i",
  async (cursor) => {
    const { replies, handle, preview, commit, empty, text } = await setup();
    const allSteps = JSON.parse(text).steps.slice(0, cursor + 1);
    await handle({
      ...preview,
      text: JSON.stringify({ ...empty, steps: allSteps }),
    });
    await handle(commit);
    await handle({
      ...identity,
      revision: 1,
      type: "MOVE_HISTORY",
      mapping,
      direction: "undo",
    });
    await handle({
      ...preview,
      revision: 2,
      text: JSON.stringify({ ...empty, steps: allSteps }),
    });
    expect(replies.at(-1)).toMatchObject({
      type: "recipe_preview",
      stepCount: cursor + 1,
      canCommit: true,
    });
    const replacement = JSON.stringify({
      ...empty,
      steps: allSteps.slice(0, cursor),
    });
    await handle({ ...preview, revision: 2, text: replacement });
    expect(replies.at(-1)).toMatchObject({
      type: "recipe_preview",
      stepCount: cursor,
      canCommit: true,
    });
    await handle({ ...commit, revision: 2, discardRedo: false });
    expect(replies.at(-1)).toMatchObject({
      type: "error",
      message: expect.stringContaining("Confirm discarding redo"),
    });
    await handle({ ...preview, revision: 2, text: replacement });
    await handle({ ...commit, revision: 2, discardRedo: true });
    expect(replies.at(-1)).toMatchObject({
      type: "repair_committed",
      newRevision: 3,
      stepCount: cursor,
      redoCount: 0,
    });
    await handle({
      ...identity,
      revision: 3,
      type: "MOVE_HISTORY",
      mapping,
      direction: "redo",
    });
    expect(replies.at(-1)).toMatchObject({
      type: "error",
      message: "No recipe step to redo.",
    });
    await handle({ ...preview, revision: 3, text: replacement });
    expect(replies.at(-1)).toMatchObject({
      type: "recipe_preview",
      canCommit: false,
    });
    await handle({ ...identity, revision: 3, type: "GET_ROWS", page: 0 });
    expect(replies.at(-1)).toMatchObject({
      type: "page",
      rows: [{ cells: ["0001", "", "x", "x", "01/02/2026", "1"] }, {}, {}],
    });
  },
);
