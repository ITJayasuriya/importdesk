import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";

it("previews mapped trimming, invalidates stale previews and revalidates duplicates without changing originals", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const identity = { sessionId: "trim", requestId: "import", revision: 0 };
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
      "asset_id,label,category,location,inspection_date,quantity\n 0001 ,Two  spaces,x,x,2026-02-01,1\n0001,B,x,x,2026-02-01,1",
    ]),
    options: { delimiter: ",", header: true },
  });
  const preview = {
    ...identity,
    requestId: "preview",
    type: "PREVIEW_TRIM",
    mapping,
    field: "asset_id",
  };
  const replyCount = replies.length;
  await handle({ ...preview, field: "invalid" });
  expect(replies).toHaveLength(replyCount + 1);
  expect(
    replies
      .slice(replyCount)
      .every((reply) => reply.type === "error" && reply.code === "REQUEST"),
  ).toBe(true);
  await handle(preview);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_preview",
    preview: {
      affected: 1,
      examples: [{ rowId: "row:1", before: " 0001 ", after: "0001" }],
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
    result: { rejected: 2 },
  });
  await handle({ ...identity, revision: 1, type: "DOWNLOAD_RECIPE", mapping });
  const download = replies.at(-1);
  if (download?.type !== "recipe_downloaded")
    throw new Error("Expected recipe");
  expect(JSON.parse(await download.file.text()).steps).toEqual([
    { operation: "trim", column: 0 },
  ]);
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  const page = replies.at(-1);
  if (page?.type !== "page") throw new Error("Expected page");
  expect(page.rows[0]?.cells.slice(0, 2)).toEqual([" 0001 ", "Two  spaces"]);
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
    result: { rejected: 0 },
  });
});
