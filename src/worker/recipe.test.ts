import { expect, it } from "vitest";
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
