import { expect, it } from "vitest";
import { parseCsv } from "../domain/csv";
import { sourceDigest } from "../domain/recipe";
import { createHandler } from "./handler";
import type { Reply, Request } from "./protocol";

async function setup(
  stepCount = 0,
  csv = "id,status,date,note\n0001, ready ,01/02/2026,",
) {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const original = new Blob([csv]);
  const options = { delimiter: "," as const, header: true };
  const source = await parseCsv(original, options);
  const identity = { sessionId: "parts", requestId: "restore", revision: 0 };
  await handle({
    ...identity,
    type: "RESTORE_SESSION",
    replaceCurrent: true,
    snapshot: {
      version: 1,
      originalName: "parts.csv",
      original,
      options,
      cursor: stepCount,
      recipe: {
        version: 2,
        destination: {
          version: 1,
          id: "parts",
          label: "Parts",
          fields: [
            {
              id: "id",
              label: "ID",
              type: "string",
              required: true,
              unique: true,
            },
            {
              id: "status",
              label: "Status",
              type: "enum",
              required: true,
              unique: false,
              values: ["Ready"],
            },
            {
              id: "date",
              label: "Date",
              type: "date",
              required: true,
              unique: false,
            },
            {
              id: "note",
              label: "Note",
              type: "string",
              required: true,
              unique: false,
            },
          ],
        },
        mapping: { id: 0, status: 1, date: 2, note: 3 },
        source: { headers: source.headers, digest: await sourceDigest(source) },
        steps: Array.from({ length: stepCount }, () => ({
          operation: "trim",
          column: 1,
        })),
      },
    },
  });
  expect(replies.at(-1)?.type).toBe("session_restored");
  return { handle, replies, identity: { ...identity, revision: 1 } };
}

it("authors custom mapped steps using canonical preview, commit, history and exact export", async () => {
  const { handle, replies, identity } = await setup();
  const steps: Extract<
    Request,
    { type: "PREVIEW_DESTINATION_STEP" }
  >["step"][] = [
    { operation: "trim", column: 1 },
    { operation: "map-value", column: 1, from: "ready", to: "Ready" },
    { column: 2, format: "DD/MM/YYYY" },
    { column: 3, value: "Filled" },
    { operation: "set-cell", column: 3, rowId: "row:1", value: "Exact" },
  ];
  for (const [index, step] of steps.entries()) {
    const command = { ...identity, revision: index + 1 };
    await handle({
      ...command,
      type: "PREVIEW_DESTINATION_STEP",
      step,
      discardRedo: false,
    });
    expect(replies.at(-1)).toMatchObject({
      type: "destination_recipe_preview",
      stepCount: index + 1,
      examples: [
        { original: { cells: ["0001", " ready ", "01/02/2026", ""] } },
      ],
    });
    await handle({
      ...command,
      type: "COMMIT_DESTINATION_RECIPE",
      previewId: identity.requestId,
      replaceCurrent: true,
    });
    expect(replies.at(-1)).toMatchObject({
      type: "destination_recipe_committed",
      newRevision: index + 2,
      stepCount: index + 1,
      redoCount: 0,
    });
  }
  await handle({
    ...identity,
    revision: 6,
    type: "EXPORT_DESTINATION",
    options: { mode: "raw", allowPartial: false },
  });
  const exported = replies.at(-1);
  if (exported?.type !== "destination_exported")
    throw new Error(JSON.stringify(exported));
  expect(await exported.result.clean.text()).toContain(
    '"0001","Ready","2026-02-01","Exact"',
  );
  expect(exported.result.receipt).toMatchObject({
    total: 1,
    accepted: 1,
    rejected: 0,
  });
});

it("requires redo-discard consent and preserves history after invalid, stale and cancelled previews", async () => {
  const { handle, replies, identity } = await setup(2);
  await handle({
    ...identity,
    type: "MOVE_DESTINATION_HISTORY",
    direction: "undo",
  });
  const command = {
    ...identity,
    revision: 2,
    type: "PREVIEW_DESTINATION_STEP",
    step: { operation: "set-cell", column: 3, rowId: "row:1", value: "Branch" },
    discardRedo: false,
  };
  await handle(command);
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("discarding redo"),
  });
  for (const change of [
    { revision: 1, discardRedo: true },
    { discardRedo: true, step: { column: 1, format: "DD/MM/YYYY" } },
    {
      discardRedo: true,
      step: { operation: "set-cell", column: 3, rowId: "row:99", value: "bad" },
    },
  ]) {
    await handle({ ...command, ...change });
    expect(replies.at(-1)?.type).toBe("error");
  }
  const pending = handle({ ...command, discardRedo: true });
  await handle({ ...identity, revision: 2, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  await handle({
    ...identity,
    revision: 2,
    type: "DOWNLOAD_DESTINATION_RECIPE",
  });
  const downloaded = replies.at(-1);
  expect(downloaded?.type).toBe("destination_recipe_downloaded");
  await handle({ ...command, discardRedo: true });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_preview",
    stepCount: 2,
  });
  await handle({
    ...identity,
    revision: 2,
    type: "COMMIT_DESTINATION_RECIPE",
    previewId: identity.requestId,
    replaceCurrent: true,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 3,
    stepCount: 2,
    redoCount: 0,
  });
});

it("rejects a 101st step without replacing the existing 100-step history", async () => {
  const { handle, replies, identity } = await setup(100);
  await handle({
    ...identity,
    type: "PREVIEW_DESTINATION_STEP",
    step: { operation: "trim", column: 1 },
    discardRedo: false,
  });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({
    ...identity,
    type: "MOVE_DESTINATION_HISTORY",
    direction: "undo",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 2,
    stepCount: 99,
    redoCount: 1,
  });
});

it("binds a newly selected row to the current source after replaying a portable bulk recipe", async () => {
  const { handle, replies, identity } = await setup(1);
  await handle({ ...identity, type: "DOWNLOAD_DESTINATION_RECIPE" });
  const downloaded = replies.at(-1);
  if (downloaded?.type !== "destination_recipe_downloaded")
    throw new Error("Missing recipe");
  const recipe = JSON.parse(await downloaded.file.text());
  recipe.source.digest = "0".repeat(64);
  await handle({
    ...identity,
    type: "PREVIEW_DESTINATION_RECIPE",
    text: JSON.stringify(recipe),
  });
  await handle({
    ...identity,
    type: "COMMIT_DESTINATION_RECIPE",
    previewId: identity.requestId,
    replaceCurrent: true,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 2,
  });
  await handle({
    ...identity,
    revision: 2,
    type: "PREVIEW_DESTINATION_STEP",
    step: {
      operation: "set-cell",
      column: 3,
      rowId: "row:1",
      value: "Selected here",
    },
    discardRedo: false,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_preview",
    stepCount: 2,
    examples: [
      { repaired: { cells: ["0001", "ready", "01/02/2026", "Selected here"] } },
    ],
  });
});

it("pages repaired custom duplicates and commits source-bound selections with undo and exclusion provenance", async () => {
  const csv =
    "id,status,date,note\n" +
    Array.from({ length: 55 }, (_, i) => `0001,Ready,2026-01-01,${i}`).join(
      "\n",
    );
  const { handle, replies, identity } = await setup(0, csv);
  await handle({
    ...identity,
    type: "GET_DESTINATION_DUPLICATES",
    column: 0,
    page: 1,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_duplicates",
    result: { total: 55, groups: 1, page: 1, rows: expect.any(Array) },
  });
  const page = replies.at(-1);
  if (page?.type !== "destination_duplicates") throw new Error("Missing page");
  expect(page.result.rows).toHaveLength(5);
  await handle({
    ...identity,
    type: "PREVIEW_DESTINATION_DUPLICATE",
    column: 1,
    retainedRowId: "row:55",
    discardRedo: false,
  });
  expect(replies.at(-1)).toMatchObject({ type: "error" });
  await handle({
    ...identity,
    type: "PREVIEW_DESTINATION_DUPLICATE",
    column: 0,
    retainedRowId: "row:55",
    discardRedo: false,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_preview",
    duplicate: { retained: { rowId: "row:55" }, affected: 54 },
  });
  await handle({
    ...identity,
    type: "COMMIT_DESTINATION_RECIPE",
    previewId: identity.requestId,
    replaceCurrent: true,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 2,
    stepCount: 1,
    result: { rejected: 54 },
  });
  await handle({
    ...identity,
    revision: 2,
    type: "GET_DESTINATION_DUPLICATES",
    column: 0,
    page: 0,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_duplicates",
    result: { total: 0, rows: [] },
  });
  await handle({
    ...identity,
    revision: 2,
    type: "MOVE_DESTINATION_HISTORY",
    direction: "undo",
  });
  await handle({
    ...identity,
    revision: 3,
    type: "GET_DESTINATION_DUPLICATES",
    column: 0,
    page: 0,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "destination_duplicates",
    result: { total: 55 },
  });
  await handle({
    ...identity,
    revision: 3,
    type: "PREVIEW_DESTINATION_DUPLICATE",
    column: 0,
    retainedRowId: "row:1",
    discardRedo: false,
  });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("discarding redo"),
  });
  const pending = handle({
    ...identity,
    revision: 3,
    type: "PREVIEW_DESTINATION_DUPLICATE",
    column: 0,
    retainedRowId: "row:1",
    discardRedo: true,
  });
  await handle({ ...identity, revision: 3, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  await handle({
    ...identity,
    revision: 2,
    type: "GET_DESTINATION_DUPLICATES",
    column: 0,
    page: 0,
  });
  expect(replies.at(-1)?.type).toBe("error");
});
