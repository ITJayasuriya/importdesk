import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";
const mapping = {
  asset_id: 0,
  label: 1,
  category: 2,
  location: 3,
  inspection_date: 4,
  quantity: 5,
};
it("binds issue pages to revision, validates filters and rejects cancelled or superseded replies", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const identity = { sessionId: "issues", requestId: "import", revision: 0 };
  await handle({
    ...identity,
    type: "IMPORT",
    options: { delimiter: ",", header: true },
    file: new Blob([
      "asset_id,label,category,location,inspection_date,quantity\n" +
        Array.from(
          { length: 1001 },
          (_, i) => `${i},A,x,x,01/02/2026,bad`,
        ).join("\n"),
    ]),
  });
  const request = {
    ...identity,
    requestId: "issues",
    type: "GET_ISSUES",
    mapping,
    page: 20,
    filter: { field: "quantity", code: "INTEGER_FORMAT" },
  };
  await handle(request);
  expect(replies.at(-1)).toMatchObject({
    type: "issues",
    result: {
      total: 1001,
      page: 20,
      issues: [{ rowId: "row:1001", rawValue: "bad" }],
    },
  });
  const before = replies.length;
  for (const invalid of [
    { page: 12000 },
    { page: -1 },
    { filter: { field: "bogus", code: null } },
    { filter: { field: null, code: "bogus" } },
  ])
    await handle({ ...request, ...invalid });
  expect(replies).toHaveLength(before + 4);
  expect(
    replies
      .slice(before)
      .every((reply) => reply.type === "error" && reply.code === "REQUEST"),
  ).toBe(true);
  let pending = handle(request);
  await handle({ ...identity, requestId: "issues", type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("cancelled");
  pending = handle(request);
  await handle({ ...identity, requestId: "page", type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.at(-1)?.type).toBe("page");
  await handle({
    ...identity,
    requestId: "edit",
    type: "PREVIEW_CELL",
    mapping,
    field: "quantity",
    rowId: "row:1001",
    value: "1",
  });
  await handle({
    ...identity,
    requestId: "commit",
    type: "COMMIT_REPAIR",
    previewId: "edit",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
  });
  await handle(request);
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...request, revision: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "issues",
    result: { total: 1000, issues: [] },
  });
  await handle({
    ...request,
    revision: 1,
    page: 0,
    filter: { field: null, code: "DATE_FORMAT" },
  });
  expect(replies.at(-1)).toMatchObject({
    type: "issues",
    result: { total: 1001 },
  });
});
