import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";

const identity = { requestId: "job", sessionId: "history", revision: 0 };
const mapping = {
  asset_id: 0,
  label: 1,
  category: 2,
  location: 3,
  inspection_date: 4,
  quantity: 5,
};
const csv =
  "asset_id,label,category,location,inspection_date,quantity\n0001,,x,x,01/02/2026,1\n0001,B,x,x,2026-02-01,1";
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
  const command = (revision: number, direction: "undo" | "redo") => ({
    ...identity,
    revision,
    type: "MOVE_HISTORY",
    direction,
    mapping,
  });
  const download = async (revision: number) => {
    await handle({ ...identity, revision, type: "DOWNLOAD_RECIPE", mapping });
    const reply = replies.at(-1);
    if (reply?.type !== "recipe_downloaded") throw new Error("Expected recipe");
    return JSON.parse(await reply.file.text()).steps;
  };
  // Use the public recipe boundary to establish three independently reversible steps.
  await handle({ ...identity, type: "DOWNLOAD_RECIPE", mapping });
  const reply = replies.at(-1);
  if (reply?.type !== "recipe_downloaded") throw new Error("Expected recipe");
  const recipe = JSON.parse(await reply.file.text());
  recipe.steps = [
    { column: 1, value: "A" },
    { column: 4, format: "DD/MM/YYYY" },
    { column: 0, retainedRowId: "row:1", excludedRowIds: ["row:2"] },
  ];
  await handle({
    ...identity,
    type: "PREVIEW_RECIPE",
    text: JSON.stringify(recipe),
  });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "job" });
  return { handle, replies, command, download, imported };
}

it("undoes/redoes ordered recipe steps with canonical counts, original strings and active-prefix downloads", async () => {
  const { handle, replies, command, download } = await setup();
  for (const [revision, direction, count, rejected, excluded] of [
    [1, "undo", 2, 2, 0],
    [2, "undo", 1, 2, 0],
    [3, "undo", 0, 2, 0],
    [4, "redo", 1, 2, 0],
    [5, "redo", 2, 2, 0],
    [6, "redo", 3, 1, 1],
  ] as const) {
    await handle(command(revision, direction));
    expect(replies.at(-1)).toMatchObject({
      type: "repair_committed",
      newRevision: revision + 1,
      stepCount: count,
      redoCount: 3 - count,
      result: { total: 2, rejected, excluded },
    });
    expect(await download(revision + 1)).toHaveLength(count);
  }
  await handle(command(7, "redo"));
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, revision: 7, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [
      { rowId: "row:1", cells: ["0001", "", "x", "x", "01/02/2026", "1"] },
      {},
    ],
  });
  await handle(command(7, "undo"));
  await handle({
    ...identity,
    revision: 8,
    type: "EXPORT",
    mapping,
    options: { mode: "raw", allowPartial: true },
  });
  expect(replies.at(-1)).toMatchObject({
    type: "exported",
    result: { receipt: { total: 2, accepted: 0, rejected: 2, excluded: 0 } },
  });
});

it("requires fresh explicit consent to discard redo and branches only after successful commit", async () => {
  const { handle, replies, command, download } = await setup();
  await handle(command(1, "undo"));
  await handle(command(2, "undo"));
  const preview = {
    ...identity,
    revision: 3,
    type: "PREVIEW_DATE",
    mapping,
    format: "MM/DD/YYYY",
  };
  const commit = {
    ...identity,
    revision: 3,
    type: "COMMIT_REPAIR",
    previewId: "job",
  };
  await handle(preview);
  await handle(commit);
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("discarding redo"),
  });
  expect(await download(3)).toEqual([{ column: 1, value: "A" }]);
  await handle({ ...commit, discardRedo: true });
  expect(replies.at(-1)?.type).toBe("error"); // Failed commits consume the preview.
  await handle(preview);
  await handle({ ...commit, discardRedo: true });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 4,
    stepCount: 2,
    redoCount: 0,
  });
  expect(await download(4)).toEqual([
    { column: 1, value: "A" },
    { column: 4, format: "MM/DD/YYYY" },
  ]);
  await handle(command(4, "redo"));
  expect(replies.at(-1)?.type).toBe("error");
});

it("keeps history atomic for cancellation, supersession, stale revisions, bad mappings and source replacement", async () => {
  const { handle, replies, command, download, imported } = await setup();
  await handle({ ...command(1, "undo"), mapping: { ...mapping, label: null } });
  expect(replies.at(-1)?.type).toBe("error");
  await handle(command(0, "undo"));
  expect(replies.at(-1)?.type).toBe("error");
  let pending = handle(command(1, "undo"));
  await handle({ ...identity, revision: 1, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  expect(await download(1)).toHaveLength(3);
  pending = handle(command(1, "undo"));
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.at(-1)?.type).toBe("page");
  expect(await download(1)).toHaveLength(3);
  await handle(command(1, "undo"));
  const preview = {
    ...identity,
    revision: 2,
    type: "PREVIEW_DATE",
    mapping,
    format: "MM/DD/YYYY",
  };
  await handle(command(2, "undo"));
  await handle({ ...preview, revision: 3 });
  pending = handle({
    ...identity,
    revision: 3,
    type: "COMMIT_REPAIR",
    previewId: "job",
    discardRedo: true,
  });
  await handle({ ...identity, revision: 3, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  await handle(command(3, "redo"));
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    stepCount: 2,
    redoCount: 1,
  });
  pending = handle(command(4, "undo"));
  await handle({ ...imported, sessionId: "replacement" });
  await pending;
  await handle({ ...command(0, "undo"), sessionId: "replacement" });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: "No recipe step to undo.",
  });
});
