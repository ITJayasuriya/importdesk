import { expect, it } from "vitest";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";

const identity = { requestId: "import", sessionId: "validation", revision: 0 };
const mapping = {
  asset_id: 0,
  label: 1,
  category: 2,
  location: 3,
  inspection_date: 4,
  quantity: 5,
};
const csv =
  "asset_id,label,category,location,inspection_date,quantity\n0001,,x,Hall,2026-02-01,1";

it("returns correlated errors for invalid payloads and preserves the confirmed original and repairs", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle({
    ...identity,
    type: "IMPORT",
    file: new Blob([csv]),
    options: { delimiter: ",", header: true },
  });
  await handle({
    ...identity,
    requestId: "fill",
    type: "PREVIEW_FILL",
    mapping,
    field: "label",
    value: "Retained repair",
  });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "fill" });
  const current = { ...identity, revision: 1 };
  for (const [index, changes] of [
    {
      type: "PREVIEW_VALUE_MAP",
      mapping,
      field: "label",
      from: "秘".repeat(22000),
      to: "replacement",
    },
    { type: "GET_ROWS", page: -1 },
    { type: "EXPORT", mapping, options: { mode: "guess", allowPartial: true } },
  ].entries()) {
    const requestId = `invalid:${index}`;
    const count = replies.length;
    await handle({ ...current, requestId, ...changes });
    expect(replies).toHaveLength(count + 1);
    expect(replies.at(-1)).toMatchObject({
      ...current,
      requestId,
      type: "error",
      code: "REQUEST",
      message: expect.stringContaining("Request "),
    });
    expect(JSON.stringify(replies.at(-1))).not.toContain("秘");
    expect(JSON.stringify(replies.at(-1))).not.toContain("replacement");
  }
  await handle({
    ...current,
    type: "EXPORT",
    mapping,
    options: { mode: "raw", allowPartial: false },
  });
  const exported = replies.at(-1);
  if (exported?.type !== "exported")
    throw new Error("Expected preserved export");
  expect(exported.result.receipt.snapshot.recipe.steps).toEqual([
    { column: 1, value: "Retained repair" },
  ]);
  expect(await exported.result.clean.text()).toContain(
    '"0001","Retained repair"',
  );
  await handle({ ...current, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{ cells: ["0001", "", "x", "Hall", "2026-02-01", "1"] }],
  });
});

it("ignores unidentifiable messages and invalid obsolete cancellation cannot abort a valid job", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  for (const input of [
    null,
    {},
    { ...identity, requestId: "", type: "GET_ROWS" },
    { ...identity, revision: -1, type: "GET_ROWS" },
  ])
    await handle(input);
  expect(replies).toEqual([]);
  const pending = handle({
    ...identity,
    type: "IMPORT",
    file: new Blob(["id\n" + "0001\n".repeat(1001)]),
    options: { delimiter: ",", header: true },
  });
  await handle({
    ...identity,
    requestId: "obsolete",
    type: "CANCEL",
    extra: true,
  });
  await pending;
  expect(replies.at(-1)).toMatchObject({
    ...identity,
    type: "imported",
    total: 1001,
  });
  expect(replies.some((reply) => reply.type === "cancelled")).toBe(false);
});
