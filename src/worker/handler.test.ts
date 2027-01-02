import { it, expect } from "vitest";
import { createHandler } from "./handler";
import { matchesReply, type Reply } from "./protocol";
const identity = { requestId: "import", sessionId: "session", revision: 0 };
const request = (text: string) => ({
  ...identity,
  type: "IMPORT",
  file: new Blob([text]),
  options: { delimiter: ",", header: true },
});
it("returns stable diagnostic codes while keeping private validation messages separate", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(request(""));
  expect(replies.at(-1)).toMatchObject({ type: "error", code: "EMPTY" });
  await handle(request('id\n"unclosed'));
  expect(replies.at(-1)).toMatchObject({ type: "error", code: "CSV" });
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({ type: "error", code: "REQUEST" });
});
it("returns only current page and refuses a different session or revision", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(request("id\n" + "0001\n".repeat(101)));
  expect(replies.at(-1)).toMatchObject({ type: "imported", total: 101 });
  expect(replies.at(-1)).toHaveProperty("rows.length", 50);
  expect(replies.at(-1)).not.toHaveProperty("file");
  await handle({ ...identity, type: "GET_ROWS", page: 2 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{ rowId: "row:101" }],
  });
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, sessionId: "other", type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)?.type).toBe("error");
});
it("cancellation and obsolete jobs cannot publish a completed source", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const pending = handle(request("id\n" + "1\n".repeat(2000)));
  await handle({ ...identity, type: "CANCEL" });
  await pending;
  expect(replies.some((reply) => reply.type === "imported")).toBe(false);
  expect(replies.some((reply) => reply.type === "cancelled")).toBe(true);
});
it("a failed replacement keeps the confirmed source and validates request boundaries", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(request("id\n0001"));
  await handle(request('id\n"broken'));
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{ cells: ["0001"] }],
  });
  const count = replies.length;
  await handle({ ...identity, type: "GET_ROWS", page: -1 });
  expect(replies).toHaveLength(count + 1);
  expect(replies.at(-1)).toMatchObject({ type: "error", code: "REQUEST" });
});
it("UI rejects obsolete request, session and revision replies", () => {
  expect(matchesReply(identity, identity)).toBe(true);
  for (const changed of [
    { requestId: "old" },
    { sessionId: "old" },
    { revision: 1 },
  ]) {
    expect(matchesReply({ ...identity, ...changed }, identity)).toBe(false);
  }
});

it("obsolete cancellation cannot abort a newer import", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const pending = handle(request("id\n" + "1\n".repeat(1000)));
  await handle({ ...identity, requestId: "old", type: "CANCEL" });
  await pending;
  expect(replies.at(-1)?.type).toBe("imported");
});

it("validates required fields without replacing source and rejects invalid/stale mappings", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(
    request(
      "asset_id,label,category,location,inspection_date,quantity\n0001,,x,Hall,2026-02-01,0",
    ),
  );
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  await handle({ ...identity, type: "VALIDATE_INVENTORY", mapping });
  expect(replies.at(-1)).toMatchObject({
    type: "validated",
    result: {
      total: 1,
      valid: 0,
      rejected: 1,
      examples: [{ rowId: "row:1", field: "label", code: "REQUIRED_EMPTY" }],
    },
  });
  await handle({
    ...identity,
    type: "VALIDATE_INVENTORY",
    mapping: { ...mapping, label: 0 },
  });
  expect(replies.at(-1)).toMatchObject({ type: "error" });
  await handle({
    ...identity,
    revision: 1,
    type: "VALIDATE_INVENTORY",
    mapping,
  });
  expect(replies.at(-1)).toMatchObject({ type: "error" });
  await handle({ ...identity, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{ cells: ["0001", "", "x", "Hall", "2026-02-01", "0"] }],
  });
});
it("cancelled or replaced validation cannot publish stale counts", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const header = "asset_id,label,category,location,inspection_date,quantity\n";
  await handle(request(header + "1,x,x,x,x,1\n".repeat(1001)));
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  let pending = handle({ ...identity, type: "VALIDATE_INVENTORY", mapping });
  await handle({ ...identity, type: "CANCEL" });
  await pending;
  expect(replies.some((reply) => reply.type === "validated")).toBe(false);
  pending = handle({ ...identity, type: "VALIDATE_INVENTORY", mapping });
  await handle({
    ...request(header + "2,y,y,y,y,2"),
    sessionId: "replacement",
  });
  await pending;
  expect(replies.some((reply) => reply.type === "validated")).toBe(false);
});

it("requires a live preview, commits atomically once and rejects obsolete revisions while originals remain unchanged", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(
    request(
      "asset_id,label,category,location,inspection_date,quantity\n0001,,x,Hall,2026-02-01,0",
    ),
  );
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  const preview = {
    ...identity,
    requestId: "preview",
    type: "PREVIEW_FILL",
    mapping,
    field: "label",
    value: "Spare",
  };
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "preview" });
  expect(replies.at(-1)?.type).toBe("error");
  await handle(preview);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_preview",
    preview: { affected: 1 },
  });
  await handle({
    ...identity,
    requestId: "commit",
    type: "COMMIT_REPAIR",
    previewId: "preview",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    stepCount: 1,
    result: { valid: 1, rejected: 0 },
  });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "preview" });
  expect(replies.at(-1)?.type).toBe("error");
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{ cells: ["0001", "", "x", "Hall", "2026-02-01", "0"] }],
  });
  await handle({ ...preview, revision: 1 });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_preview",
    preview: { affected: 0 },
  });
});
it("cancelled previews/commits cannot mutate the repair revision", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(
    request(
      "asset_id,label,category,location,inspection_date,quantity\n" +
        "1,,x,x,x,1\n".repeat(1001),
    ),
  );
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  const preview = {
    ...identity,
    type: "PREVIEW_FILL",
    mapping,
    field: "label",
    value: "Spare",
  };
  let pending = handle(preview);
  await handle({ ...identity, type: "CANCEL" });
  await pending;
  expect(replies.some((r) => r.type === "repair_preview")).toBe(false);
  await handle(preview);
  pending = handle({
    ...identity,
    type: "COMMIT_REPAIR",
    previewId: identity.requestId,
  });
  await handle({ ...identity, type: "CANCEL" });
  await pending;
  expect(replies.some((r) => r.type === "repair_committed")).toBe(false);
  await handle({ ...identity, type: "VALIDATE_INVENTORY", mapping });
  expect(replies.at(-1)).toMatchObject({
    type: "validated",
    result: { rejected: 1001 },
  });
});

it("revalidates global uniqueness after a missing-ID repair without mutating originals", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(
    request(
      "asset_id,label,category,location,inspection_date,quantity\n0001,A,x,x,2026-02-01,1\n,B,x,x,2026-02-01,1",
    ),
  );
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
    requestId: "preview",
    type: "PREVIEW_FILL",
    mapping,
    field: "asset_id",
    value: "0001",
  });
  await handle({
    ...identity,
    requestId: "commit",
    type: "COMMIT_REPAIR",
    previewId: "preview",
  });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    result: {
      total: 2,
      valid: 0,
      rejected: 2,
      issueCount: 2,
      examples: [
        { rowId: "row:1", code: "DUPLICATE_ID" },
        { rowId: "row:2", code: "DUPLICATE_ID" },
      ],
    },
  });
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  const last = replies.at(-1);
  expect(last?.type === "page" && last.rows[1]?.cells[0]).toBe("");
});

it("date repair uses confirmed mapping, invalidates stale previews, and rechecks the committed revision", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  await handle(
    request(
      "asset_id,label,category,location,inspection_date,quantity\n0001,A,x,x,01/02/2026,1\n0002,B,x,x,31/02/2026,1",
    ),
  );
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  const preview = {
    ...identity,
    requestId: "date",
    type: "PREVIEW_DATE",
    mapping,
    format: "DD/MM/YYYY",
  };
  await handle({ ...preview, mapping: { ...mapping, inspection_date: 0 } });
  expect(replies.at(-1)?.type).toBe("error");
  const count = replies.length;
  await handle({ ...preview, format: "guess" });
  expect(replies).toHaveLength(count + 1);
  expect(replies.at(-1)).toMatchObject({ type: "error", code: "REQUEST" });
  await handle(preview);
  expect(replies.at(-1)).toMatchObject({
    type: "repair_preview",
    preview: {
      affected: 1,
      examples: [{ before: "01/02/2026", after: "2026-02-01" }],
    },
  });
  await handle({ ...identity, type: "VALIDATE_INVENTORY", mapping });
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "date" });
  expect(replies.at(-1)?.type).toBe("error");
  await handle(preview);
  const cancelled = handle({
    ...identity,
    type: "COMMIT_REPAIR",
    previewId: "date",
  });
  await handle({ ...identity, type: "CANCEL" });
  await cancelled;
  await handle({ ...identity, type: "VALIDATE_INVENTORY", mapping });
  expect(replies.at(-1)).toMatchObject({
    type: "validated",
    result: { rejected: 2 },
  });
  await handle(preview);
  await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "date" });
  expect(replies.at(-1)).toMatchObject({
    type: "repair_committed",
    newRevision: 1,
    result: {
      valid: 1,
      rejected: 1,
      examples: [{ rowId: "row:2", code: "DATE_FORMAT" }],
    },
  });
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [
      { cells: ["0001", "A", "x", "x", "01/02/2026", "1"] },
      { cells: ["0002", "B", "x", "x", "31/02/2026", "1"] },
    ],
  });
});

it("exports only the current repaired revision with explicit partial/safety options", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const mapping = {
    asset_id: 0,
    label: 1,
    category: 2,
    location: 3,
    inspection_date: 4,
    quantity: 5,
  };
  await handle(
    request(
      "asset_id,label,category,location,inspection_date,quantity\n0001,,x,Hall,2026-02-01,-1",
    ),
  );
  const command = {
    ...identity,
    requestId: "export",
    type: "EXPORT",
    mapping,
    options: { mode: "raw", allowPartial: false },
  };
  await handle(command);
  expect(replies.at(-1)).toMatchObject({
    type: "error",
    message: expect.stringContaining("Blocking issues"),
  });
  await handle({
    ...identity,
    requestId: "fill",
    type: "PREVIEW_FILL",
    mapping,
    field: "label",
    value: "=1",
  });
  await handle({
    ...identity,
    requestId: "commit",
    type: "COMMIT_REPAIR",
    previewId: "fill",
  });
  await handle(command);
  expect(replies.at(-1)?.type).toBe("error");
  await handle({
    ...command,
    revision: 1,
    options: { mode: "spreadsheet", allowPartial: false },
  });
  const last = replies.at(-1)!;
  expect(last).toMatchObject({
    type: "exported",
    sessionId: "session",
    revision: 1,
    requestId: "export",
    result: {
      receipt: { total: 1, accepted: 1, rejected: 0, escapedCells: 2 },
    },
  });
  if (last.type !== "exported") throw new Error("Expected export");
  expect(await last.result.clean.text()).toContain(
    '"0001","\'=1","x","Hall","2026-02-01","\'-1"',
  );
  expect(last).not.toHaveProperty("mapping");
  expect(last).not.toHaveProperty("file");
  await handle({ ...identity, revision: 1, type: "GET_ROWS", page: 0 });
  expect(replies.at(-1)).toMatchObject({
    type: "page",
    rows: [{ cells: ["0001", "", "x", "Hall", "2026-02-01", "-1"] }],
  });
  const count = replies.length;
  for (const options of [
    { mode: "guess", allowPartial: true },
    { mode: "raw" },
    { mode: "raw", allowPartial: "yes" },
  ])
    await handle({ ...command, revision: 1, options });
  expect(replies).toHaveLength(count + 3);
  expect(
    replies
      .slice(count)
      .every((reply) => reply.type === "error" && reply.code === "REQUEST"),
  ).toBe(true);
});

it("cancelled and superseded exports publish no artifacts or stale receipt", async () => {
  const replies: Reply[] = [];
  const handle = createHandler((reply) => replies.push(reply));
  const header = "asset_id,label,category,location,inspection_date,quantity\n";
  await handle(
    request(
      header +
        Array.from(
          { length: 1100 },
          (_, i) => `${i},A,x,Hall,2026-02-01,1`,
        ).join("\n"),
    ),
  );
  const command = {
    ...identity,
    requestId: "export",
    type: "EXPORT",
    mapping: {
      asset_id: 0,
      label: 1,
      category: 2,
      location: 3,
      inspection_date: 4,
      quantity: 5,
    },
    options: { mode: "raw", allowPartial: false },
  };
  let pending = handle(command);
  await handle({ ...command, type: "CANCEL" });
  await pending;
  expect(replies.some((reply) => reply.type === "exported")).toBe(false);
  pending = handle(command);
  await handle({ ...identity, requestId: "page", type: "GET_ROWS", page: 0 });
  await pending;
  expect(replies.some((reply) => reply.type === "exported")).toBe(false);
  let published = false;
  const second = createHandler((reply) => {
    if (reply.type === "exported") published = true;
  });
  await second(request(header + "1,A,x,Hall,2026-02-01,1\n".repeat(1100)));
  pending = second({
    ...command,
    options: { mode: "raw", allowPartial: true },
  });
  await second({
    ...request(header + "0002,B,x,Hall,2026-02-01,1"),
    sessionId: "replacement",
  });
  await pending;
  expect(published).toBe(false);
  await handle(command);
  const last = replies.at(-1);
  expect(last).toMatchObject({
    type: "exported",
    result: { receipt: { accepted: 1100, rejected: 0 } },
  });
});
