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
  expect(replies).toHaveLength(count + 3);
  expect(
    replies
      .slice(count)
      .every((reply) => reply.type === "error" && reply.code === "REQUEST"),
  ).toBe(true);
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

const previewChoice = {
  ...identity,
  requestId: "choice",
  type: "PREVIEW_DUPLICATE",
  mapping,
  retainedRowId: "row:2",
};
const commitChoice = {
  ...identity,
  requestId: "commit-choice",
  type: "COMMIT_REPAIR",
  previewId: "choice",
};
it("commits a single-use retained-row preview atomically and exports every excluded original", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(
    request(
      "0001,A,x,x,2026-02-01,1\n0001,B,x,x,2026-02-01,1\n1,C,x,x,2026-02-01,1",
    ),
  );
  await handle(previewChoice);
  expect(replies.at(-1)).toMatchObject({
    type: "duplicate_preview",
    preview: {
      retained: { rowId: "row:2" },
      affected: 1,
      examples: [{ rowId: "row:1" }],
    },
  });
  await handle(commitChoice);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    stepCount: 1,
    result: { total: 3, valid: 2, rejected: 1, excluded: 1 },
  });
  await handle(commitChoice);
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...query, revision: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "duplicates",
    result: { total: 0, rows: [] },
  });
  await handle({ ...previewChoice, revision: 1, retainedRowId: "row:1" });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({
    ...identity,
    revision: 1,
    type: "EXPORT",
    mapping,
    options: { mode: "raw", allowPartial: true },
  });
  const exported = replies.at(-1);
  if (exported?.type !== "exported") throw new Error("Expected export");
  expect(exported.result.receipt).toMatchObject({
    total: 3,
    accepted: 2,
    rejected: 1,
    excluded: 1,
  });
  expect(await exported.result.clean.text()).toContain('"0001","B"');
  expect(await exported.result.rejected.text()).toContain("DUPLICATE_EXCLUDED");
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [
      { rowId: "row:1", cells: ["0001", "A", "x", "x", "2026-02-01", "1"] },
      { rowId: "row:2" },
      { rowId: "row:3" },
    ],
  });
});
it("invalidates duplicate previews on commands, session changes and cancellation without applying exclusions", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(request("0001,A,x,x,2026-02-01,1\n".repeat(1001)));
  await handle(previewChoice);
  await handle(query);
  await handle(commitChoice);
  expect(replies.at(-1)?.type).toBe("error");
  await handle(previewChoice);
  const commit = handle(commitChoice);
  await handle({ ...commitChoice, type: "CANCEL" });
  await commit;
  expect(replies.at(-1)?.type).toBe("cancelled");
  await handle(query);
  expect(replies.at(-1)).toMatchObject({
    type: "duplicates",
    revision: 0,
    result: { total: 1001 },
  });
  const before = replies.filter(
    (reply) => reply.type === "duplicate_preview",
  ).length;
  const pending = handle(previewChoice);
  await handle({ ...previewChoice, type: "CANCEL" });
  await pending;
  expect(
    replies.filter((reply) => reply.type === "duplicate_preview"),
  ).toHaveLength(before);
  await handle(previewChoice);
  await handle({ ...request("0002,Z,x,x,2026-02-01,1"), sessionId: "new" });
  await handle({ ...commitChoice, sessionId: "new" });
  expect(replies.at(-1)?.type).toBe("error");
  expect(replies.some((reply) => reply.type === "repair_committed")).toBe(
    false,
  );
});
