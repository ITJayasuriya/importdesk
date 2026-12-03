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
