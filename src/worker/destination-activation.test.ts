import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";

const identity = { sessionId: "parts", requestId: "preview", revision: 0 };
const destination = {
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
      id: "notes",
      label: "Notes",
      type: "string",
      required: false,
      unique: false,
    },
  ],
};
const preview = {
  ...identity,
  type: "PREVIEW_DESTINATION_SCHEMA",
  text: JSON.stringify(destination),
  mapping: { serial: 0, cost: 1, notes: null },
};
const commit = {
  ...identity,
  requestId: "apply",
  type: "COMMIT_DESTINATION_RECIPE",
  previewId: "preview",
  replaceCurrent: true,
};
async function setup(namedHeaders = true) {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([
      (namedHeaders ? "serial,cost" : "serial") +
        "\n0001,1.234567890123456789\n0002,bad",
    ]),
    options: { delimiter: ",", header: true },
  });
  return { handle, replies };
}

it.each([true, false])(
  "activates confirmed mappings with exact exports and recoverable history with namedHeaders=%j",
  async (namedHeaders) => {
    const { handle, replies } = await setup(namedHeaders);
    await handle(preview);
    expect(replies.at(-1)).toMatchObject({
      type: "destination_recipe_preview",
      origin: "PREVIEW_DESTINATION_SCHEMA",
      destination,
      mapping: preview.mapping,
      stepCount: 0,
      result: { total: 2, valid: 1, rejected: 1 },
    });
    await handle(commit);
    expect(replies.at(-1)).toMatchObject({
      type: "destination_recipe_committed",
      newRevision: 1,
      stepCount: 0,
      redoCount: 0,
    });
    await handle({
      ...identity,
      revision: 1,
      type: "PREVIEW_DESTINATION_STEP",
      step: { operation: "set-cell", column: 1, rowId: "row:2", value: "2.50" },
      discardRedo: false,
    });
    await handle({ ...commit, revision: 1 });
    await handle({
      ...identity,
      revision: 2,
      type: "MOVE_DESTINATION_HISTORY",
      direction: "undo",
    });
    // Previewing a new destination must retain the active destination and redo branch.
    await handle({ ...preview, revision: 3 });
    await handle({
      ...identity,
      revision: 3,
      type: "PREPARE_SESSION",
      mapping: {
        asset_id: null,
        label: null,
        category: null,
        location: null,
        inspection_date: null,
        quantity: null,
      },
    });
    const saved = replies.at(-1);
    if (saved?.type !== "session_prepared")
      throw new Error("Expected snapshot");
    expect(saved.snapshot).toMatchObject({
      cursor: 0,
      recipe: {
        destination,
        source: { headers: namedHeaders ? ["serial", "cost"] : ["serial"] },
        mapping: preview.mapping,
        steps: [{ value: "2.50" }],
      },
    });
    expect(saved.snapshot.recipe.source.digest).toMatch(/^[a-f0-9]{64}$/);
    expect(saved.snapshot.recipe.source.digest).not.toBe("0".repeat(64));
    await handle({ ...commit, revision: 3 });
    expect(replies.at(-1)?.type).toBe("error");
    await handle({ ...preview, revision: 3 });
    await handle({ ...commit, revision: 3 });
    expect(replies.at(-1)).toMatchObject({
      type: "destination_recipe_committed",
      newRevision: 4,
      stepCount: 0,
      redoCount: 0,
    });
    await handle({
      ...identity,
      revision: 4,
      type: "EXPORT_DESTINATION",
      options: { mode: "raw", allowPartial: true },
    });
    const exported = replies.at(-1);
    if (exported?.type !== "destination_exported")
      throw new Error("Expected export");
    expect(await exported.result.clean.text()).toBe(
      '"serial","cost","notes"\r\n"0001","1.234567890123456789",""\r\n',
    );
    expect(exported.result.receipt).toMatchObject({
      total: 2,
      accepted: 1,
      rejected: 1,
      snapshot: { recipe: { steps: [] } },
    });
  },
);

it("rejects malformed mappings, absent replacement consent, stale revisions and consumed previews", async () => {
  const { handle, replies } = await setup();
  for (const mapping of [
    { serial: 0, cost: 1 },
    { ...preview.mapping, extra: null },
    { ...preview.mapping, cost: 0 },
    { ...preview.mapping, serial: null },
  ]) {
    await handle({ ...preview, mapping });
    expect(replies.at(-1)?.type).toBe("error");
  }
  await handle(preview);
  await handle({ ...commit, replaceCurrent: false });
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("Confirm replacing"),
  });
  await handle(commit);
  expect(replies.at(-1)?.type).toBe("error");
  await handle(preview);
  await handle({ ...commit, revision: 1 });
  expect(replies.at(-1)?.type).toBe("error");
  await handle(preview);
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  await handle(commit);
  expect(replies.at(-1)?.type).toBe("error");
});

it("never publishes cancelled or superseded mapped-schema previews", async () => {
  const { handle, replies } = await setup();
  let pending = handle(preview);
  await handle({ ...identity, type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  pending = handle(preview);
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.at(-1)?.type).toBe("page");
  expect(
    replies.some((reply) => reply.type === "destination_recipe_preview"),
  ).toBe(false);
});
