import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";
const identity = { requestId: "import", sessionId: "s", revision: 0 };
const header = "asset_id,label,category,location,inspection_date,quantity\n";
const mapping = {
  asset_id: 0,
  label: 1,
  category: 2,
  location: 3,
  inspection_date: 4,
  quantity: 5,
};
const request = (rows: string) => ({
  ...identity,
  type: "IMPORT",
  file: new Blob([header + rows]),
  options: { delimiter: ",", header: true },
});
const query = {
  ...identity,
  requestId: "duplicates",
  type: "GET_DUPLICATES",
  mapping,
  page: 0,
};
it("returns bounded duplicate pages for repaired keys, with revision and mapping guards", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(
    request("0001,A,x,x,2026-02-01,1\n".repeat(51) + ",B,x,x,2026-02-01,1"),
  );
  await handle(query);
  expect(replies.at(-1)).toMatchObject({
    type: "duplicates",
    requestId: "duplicates",
    revision: 0,
    result: { page: 0, total: 51, groups: 1, rows: expect.any(Array) },
  });
  const first = replies.at(-1)!;
  if (first.type !== "duplicates") throw new Error("Expected duplicates");
  expect(first.result.rows).toHaveLength(50);
  await handle({ ...query, page: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "duplicates",
    result: { rows: [{ rowId: "row:51" }] },
  });
  await handle({
    ...identity,
    requestId: "fill",
    type: "PREVIEW_FILL",
    mapping,
    field: "asset_id",
    value: "0001",
  });
  await handle({
    ...identity,
    requestId: "commit",
    type: "COMMIT_REPAIR",
    previewId: "fill",
  });
  await handle(query);
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...query, revision: 1, page: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "duplicates",
    result: {
      total: 52,
      rows: [
        { rowId: "row:51" },
        { rowId: "row:52", cells: ["0001", "B", "x", "x", "2026-02-01", "1"] },
      ],
    },
  });
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [
      { rowId: "row:51" },
      { rowId: "row:52", cells: ["", "B", "x", "x", "2026-02-01", "1"] },
    ],
  });
  for (const changes of [
    { sessionId: "old" },
    { mapping: { ...mapping, asset_id: null } },
    { mapping: { ...mapping, asset_id: 1 } },
  ]) {
    await handle({ ...query, revision: 1, ...changes });
    expect(replies.at(-1)?.type).toBe("error");
  }
  const count = replies.length;
  for (const page of [-1, 0.5, 2000])
    await handle({ ...query, revision: 1, page });
  expect(replies).toHaveLength(count);
});
it("suppresses cancelled, superseded and replaced duplicate queries", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(request("0001,A,x,x,2026-02-01,1\n".repeat(1001)));
  let pending = handle(query);
  await handle({ ...query, type: "CANCEL" });
  await pending;
  expect(replies.some((r) => r.type === "duplicates")).toBe(false);
  pending = handle(query);
  await handle({ ...identity, requestId: "page", type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.some((r) => r.type === "duplicates")).toBe(false);
  pending = handle(query);
  await handle({
    ...request("0002,B,x,x,2026-02-01,1"),
    sessionId: "replacement",
  });
  await pending;
  expect(replies.some((r) => r.type === "duplicates")).toBe(false);
  await handle({ ...query, sessionId: "replacement" });
  expect(replies.at(-1)).toMatchObject({
    type: "duplicates",
    result: { total: 0, groups: 0, rows: [] },
  });
});
