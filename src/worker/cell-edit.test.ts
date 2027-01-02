import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";

it("edits one stable record with bounded inputs, single-use previews, history and replay", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const identity = { sessionId: "map", requestId: "import", revision: 0 };
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([
      "asset_id,label,category,location,inspection_date,quantity\n0001,A,old,x,2026-02-01,1\n0002,B,old,x,2026-02-01,1\n0003,C,old,x,2026-02-01,1",
    ]),
    options: { delimiter: ",", header: true },
  });
  const preview = {
    ...identity,
    requestId: "preview",
    type: "PREVIEW_CELL",
    mapping,
    field: "category",
    rowId: "row:1",
    value: "0007",
  };
  const count = replies.length;
  await handle({ ...preview, value: "界".repeat(22000) });
  await handle({ ...preview, field: "invalid" });
  expect(replies).toHaveLength(count + 2);
  expect(
    replies
      .slice(count)
      .every((reply) => reply.type === "error" && reply.code === "REQUEST"),
  ).toBe(true);
  await handle({ ...preview, rowId: "row:999" });
  expect(replies.at(-1)).toMatchObject({ type: "error" });
  await handle(preview);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_preview",
    preview: {
      affected: 1,
      examples: [{ rowId: "row:1", before: "old", after: "0007" }],
    },
  });
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "preview" });
  expect(replies.at(-1)?.type).toBe("error");
  await handle(preview);
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "preview" });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    stepCount: 1,
    result: { rejected: 0 },
  });
  await handle({ ...identity, revision: 1, type: "DOWNLOAD_RECIPE", mapping });
  const download = replies.at(-1);
  if (download?.type !== "recipe_downloaded")
    throw new Error("Expected recipe");
  const text = await download.file.text();
  expect(JSON.parse(text).steps).toEqual([
    { operation: "set-cell", column: 2, rowId: "row:1", value: "0007" },
  ]);
  await handle({
    ...identity,
    revision: 1,
    type: "MOVE_HISTORY",
    direction: "undo",
    mapping,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 2,
    stepCount: 0,
    redoCount: 1,
  });
  await handle({ ...identity, revision: 2, type: "PREVIEW_RECIPE", text });
  const replay = replies.at(-1);
  if (replay?.type !== "recipe_preview") throw new Error("Expected replay");
  expect(replay.examples.map((row) => row.repaired.cells[2])).toEqual([
    "0007",
    "old",
    "old",
  ]);
  await handle({ ...preview, revision: 2, value: "" });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_preview",
    preview: { affected: 1, examples: [{ after: "" }] },
  });
  await handle({ ...identity, revision: 2, type: "GET_ROWS", page: 0 });
  const page = replies.at(-1);
  if (page?.type !== "page") throw new Error("Expected page");
  expect(page.rows.map((row) => row.cells[2])).toEqual(["old", "old", "old"]);
});

it("cancelled and superseded manual-cell previews cannot publish stale repairs", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const identity = {
    sessionId: "cancel-map",
    requestId: "source",
    revision: 0,
  };
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([
      "asset_id,label,category,location,inspection_date,quantity\n" +
        Array.from(
          { length: 1001 },
          (_, i) => `${i},A,old,x,2026-02-01,1`,
        ).join("\n"),
    ]),
    options: { delimiter: ",", header: true },
  });
  const preview = {
    ...identity,
    requestId: "preview",
    type: "PREVIEW_CELL",
    mapping,
    field: "category",
    rowId: "row:1001",
    value: "new",
  };
  let pending = handle(preview);
  await handle({ ...preview, type: "CANCEL" });
  await pending;
  expect(replies.some((reply) => reply.type === "repair_preview")).toBe(false);
  pending = handle(preview);
  await handle({ ...identity, requestId: "page", type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.some((reply) => reply.type === "repair_preview")).toBe(false);
  await handle(preview);
  pending = handle({
    ...identity,
    requestId: "commit",
    type: "COMMIT_REPAIR",
    previewId: "preview",
  });
  await handle({ ...identity, requestId: "commit", type: "CANCEL" });
  await pending;
  expect(replies.some((reply) => reply.type === "repair_committed")).toBe(
    false,
  );
  await handle({
    ...identity,
    requestId: "download",
    type: "DOWNLOAD_RECIPE",
    mapping,
  });
  const download = replies.at(-1);
  if (download?.type !== "recipe_downloaded")
    throw new Error("Expected recipe");
  expect(JSON.parse(await download.file.text()).steps).toEqual([]);
});

it("manual edits distinguish absent/empty cells and refuse excluded rows", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const identity = { sessionId: "short", requestId: "import", revision: 0 };
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([
      'asset_id,label,category,location,inspection_date,quantity\n0001,"First\nlabel",x,x,2026-02-01,1\n0001',
    ]),
    options: { delimiter: ",", header: true },
  });
  const edit = {
    ...identity,
    requestId: "edit",
    type: "PREVIEW_CELL",
    mapping,
    field: "quantity",
    rowId: "row:2",
    value: "",
  };
  await handle(edit);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_preview",
    preview: {
      affected: 1,
      examples: [{ rowId: "row:2", sourceLine: 4, before: null, after: "" }],
    },
  });
  await handle({
    ...identity,
    requestId: "exclude",
    type: "PREVIEW_DUPLICATE",
    mapping,
    retainedRowId: "row:1",
  });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "exclude" });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
  });
  await handle({ ...edit, revision: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("excluded"),
  });
  await handle({ ...edit, revision: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("unavailable"),
  });
});
