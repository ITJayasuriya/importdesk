import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";
const identity = { requestId: "session", sessionId: "source", revision: 0 };
const mapping = {
  asset_id: 0,
  label: 1,
  category: 2,
  location: 3,
  inspection_date: 4,
  quantity: 5,
};
const csv =
  'asset_id;label;category;location;inspection_date;quantity\r\n0001;"two\nlines";x;x;01/02/2026;1\r\n0002;;x;x;2026-02-01;2';
async function setup() {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle({
    ...identity,
    type: "IMPORT",
    file: new File([csv], "inventory.csv"),
    options: { delimiter: ";", header: true },
  });
  await handle({
    ...identity,
    type: "PREVIEW_FILL",
    mapping,
    field: "label",
    value: "Fixed",
  });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "session" });
  await handle({
    ...identity,
    revision: 1,
    type: "MOVE_HISTORY",
    mapping,
    direction: "undo",
  });
  await handle({ ...identity, revision: 2, type: "PREPARE_SESSION", mapping });
  const reply = replies.at(-1);
  if (reply?.type !== "session_prepared")
    throw new Error(JSON.stringify(reply));
  return { replies, handle, snapshot: reply.snapshot };
}
it("prepares original bytes, options and full redo and atomically restores bounded original pages", async () => {
  const { snapshot } = await setup();
  expect(snapshot).toMatchObject({
    originalName: "inventory.csv",
    options: { delimiter: ";", header: true },
    cursor: 0,
    recipe: { version: 2, steps: [{ column: 1, value: "Fixed" }] },
  });
  expect(await snapshot.original.text()).toBe(csv);
  const replies: Reply[] = [];
  const handle = createHandler((r) => replies.push(r));
  await handle({
    ...identity,
    type: "RESTORE_SESSION",
    snapshot,
    replaceCurrent: true,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "session_restored",
    newRevision: 1,
    stepCount: 0,
    redoCount: 1,
    total: 2,
    rows: [
      {
        rowId: "row:1",
        cells: ["0001", "two\nlines", "x", "x", "01/02/2026", "1"],
      },
      { rowId: "row:2", cells: ["0002", "", "x", "x", "2026-02-01", "2"] },
    ],
    result: { rejected: 2 },
  });
  await handle({
    ...identity,
    revision: 1,
    type: "MOVE_DESTINATION_HISTORY",
    direction: "redo",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 2,
    stepCount: 1,
    redoCount: 0,
    result: { rejected: 1 },
  });
  await handle({ ...identity, revision: 2, type: "PREPARE_SESSION", mapping });
  expect(replies.at(-1)).toMatchObject({
    type: "session_prepared",
    snapshot: { cursor: 1, recipe: snapshot.recipe },
  });
});
it("rejects stale preparation/replacement, missing consent, changed bytes and corrupt redo without losing the current source", async () => {
  const { handle, replies, snapshot } = await setup();
  for (const change of [
    { revision: 0 },
    { sessionId: "obsolete" },
    { replaceCurrent: false },
    { snapshot: { ...snapshot, original: new Blob(["wrong\n0009"]) } },
    {
      snapshot: {
        ...snapshot,
        recipe: {
          ...snapshot.recipe,
          steps: [
            { operation: "set-cell", column: 1, rowId: "row:99", value: "bad" },
          ],
        },
      },
    },
  ]) {
    await handle({
      ...identity,
      revision: 2,
      type: "RESTORE_SESSION",
      snapshot,
      replaceCurrent: true,
      ...change,
    });
    expect(replies.at(-1)?.type).toBe("error");
  }
  await handle({ ...identity, revision: 1, type: "PREPARE_SESSION", mapping });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, revision: 2, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{}, { cells: ["0002", "", "x", "x", "2026-02-01", "2"] }],
  });
});
it("suppresses cancelled and superseded snapshot/restore replies and preserves the prior revision", async () => {
  const { handle, replies, snapshot } = await setup();
  for (const type of ["PREPARE_SESSION", "RESTORE_SESSION"]) {
    const request = {
      ...identity,
      revision: 2,
      type,
      ...(type === "PREPARE_SESSION"
        ? { mapping }
        : { snapshot, replaceCurrent: true }),
    };
    let pending = handle(request);
    await handle({ ...identity, revision: 2, type: "CANCEL" });
    await pending;
    expect(replies.at(-1)?.type).toBe("cancelled");
    pending = handle(request);
    await handle({ ...identity, revision: 2, type: "GET_ROWS", page: 0 });
    await pending;
    expect(replies.at(-1)?.type).toBe("page");
  }
  await handle({ ...identity, revision: 2, type: "PREPARE_SESSION", mapping });
  expect(replies.at(-1)).toMatchObject({
    type: "session_prepared",
    snapshot: { cursor: 0 },
  });
});
