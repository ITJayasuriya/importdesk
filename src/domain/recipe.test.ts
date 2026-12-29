import { expect, it, vi } from "vitest";
import { parseCsv } from "./csv";
import { readRecipe, replayRecipe, sourceDigest, RECIPE_BYTES } from "./recipe";
import { repairedRow, excludedRowIds } from "./repair";
import { exportInventory } from "./export";
const mapping = {
  asset_id: 0,
  label: 1,
  category: 2,
  location: 3,
  inspection_date: 4,
  quantity: 5,
};
const fixture =
  "asset_id,label,category,location,inspection_date,quantity\n0001,,x,x,01/02/2026,1\n0001,B,x,x,2026-02-01,2\n1,C,x,x,2026-02-01,3";
const source = () =>
  parseCsv(new Blob([fixture]), { delimiter: ",", header: true });
async function recipe() {
  const original = await source();
  return {
    version: 1,
    schema: "inventory-v1",
    source: { headers: original.headers, digest: await sourceDigest(original) },
    mapping,
    steps: [
      { column: 1, value: "Repaired" },
      { column: 4, format: "DD/MM/YYYY" },
      { column: 0, retainedRowId: "row:1", excludedRowIds: ["row:2"] },
    ],
  };
}
it("round-trips ordered recipes deterministically with all originals accounted for", async () => {
  const original = await source();
  const parsed = readRecipe(JSON.stringify(await recipe()));
  const steps = await replayRecipe(parsed, original, () => false);
  const again = await replayRecipe(
    readRecipe(JSON.stringify(parsed)),
    original,
    () => false,
  );
  expect(steps).toEqual(again);
  expect(repairedRow(original.rows[0]!, steps!)).toMatchObject({
    rowId: "row:1",
    cells: ["0001", "Repaired", "x", "x", "2026-02-01", "1"],
  });
  expect(original.rows[0]!.cells[1]).toBe("");
  const result = await exportInventory(
    original,
    mapping,
    { mode: "raw", allowPartial: true },
    () => false,
    (row) => repairedRow(row, steps!),
    excludedRowIds(steps!),
  );
  expect(result?.receipt).toMatchObject({
    total: 3,
    accepted: 2,
    rejected: 1,
    excluded: 1,
  });
  expect(await result?.rejected.text()).toContain("DUPLICATE_EXCLUDED");
});
it("rejects unsupported versions, executable extras, invalid operations and oversized JSON with paths", async () => {
  const valid = await recipe();
  for (const bad of [
    { ...valid, version: 2 },
    { ...valid, code: "alert(1)" },
    { ...valid, steps: [{ column: 1, regex: ".*" }] },
    { ...valid, steps: Array(101).fill({ column: 1, value: "x" }) },
  ])
    expect(() => readRecipe(JSON.stringify(bad))).toThrow(/Recipe/);
  expect(() => readRecipe("not json")).toThrow("valid JSON");
  expect(() => readRecipe(" ".repeat(RECIPE_BYTES + 1))).toThrow("4 MiB");
  expect(() =>
    readRecipe(
      JSON.stringify({ ...valid, steps: [{ column: -1, value: "x" }] }),
    ),
  ).toThrow("steps.0");
});
it("guards mapping, UTF-8 values, duplicate scope, source identity and cancellation", async () => {
  const original = await source();
  const valid = readRecipe(JSON.stringify(await recipe()));
  for (const steps of [
    [{ column: 1, value: " " }],
    [{ column: 1, value: "界".repeat(30000) }],
    [{ column: 1, format: "DD/MM/YYYY" }],
    [{ column: 0, retainedRowId: "row:1", excludedRowIds: ["row:3"] }],
  ])
    await expect(
      replayRecipe(
        readRecipe(JSON.stringify({ ...valid, steps })),
        original,
        () => false,
      ),
    ).rejects.toThrow();
  const changed = await source();
  changed.rows[2]!.cells[1] = "Changed";
  await expect(replayRecipe(valid, changed, () => false)).rejects.toThrow(
    "identical original",
  );
  await expect(
    replayRecipe(
      { ...valid, mapping: { ...mapping, label: 0 } },
      original,
      () => false,
    ),
  ).rejects.toThrow("mapped more than once");
  await expect(
    replayRecipe(
      { ...valid, source: { ...valid.source, headers: ["other"] } },
      original,
      () => false,
    ),
  ).rejects.toThrow("headers differ");
  expect(await replayRecipe(valid, original, () => true)).toBeNull();
  const reusable = { ...valid, steps: valid.steps.slice(0, 2) };
  expect(await replayRecipe(reusable, changed, () => false)).toHaveLength(2);
});

it("round-trips explicit trim, exact-value mapping and source-bound manual cell edits", async () => {
  const original = await source();
  const valid = readRecipe(
    JSON.stringify({
      ...(await recipe()),
      steps: [
        {
          operation: "set-cell",
          column: 1,
          rowId: "row:1",
          value: "  Spare  ",
        },
        { operation: "trim", column: 1 },
        { operation: "map-value", column: 2, from: "x", to: "Equipment" },
        { operation: "set-cell", column: 5, rowId: "row:3", value: "0009" },
      ],
    }),
  );
  const steps = await replayRecipe(valid, original, () => false);
  expect(steps).toEqual(valid.steps);
  expect(repairedRow(original.rows[0]!, steps!).cells).toEqual([
    "0001",
    "Spare",
    "Equipment",
    "x",
    "01/02/2026",
    "1",
  ]);
  expect(repairedRow(original.rows[2]!, steps!).cells[5]).toBe("0009");
  expect(original.rows[0]!.cells[1]).toBe("");
  const changed = structuredClone(original);
  changed.rows[0]!.cells[0] = "0002";
  await expect(replayRecipe(valid, changed, () => false)).rejects.toThrow(
    "identical original",
  );
  const reusable = { ...valid, steps: valid.steps.slice(1, 3) };
  expect(await replayRecipe(reusable, changed, () => false)).toHaveLength(2);
  for (const step of [
    { operation: "set-cell", column: 1, rowId: "row:9", value: "" },
    { operation: "trim", column: 9 },
  ])
    await expect(
      replayRecipe(
        readRecipe(JSON.stringify({ ...valid, steps: [step] })),
        original,
        () => false,
      ),
    ).rejects.toThrow("steps.0");
  for (const step of [
    { operation: "map-value", column: 1, from: "x", to: "界".repeat(30000) },
    {
      operation: "set-cell",
      column: 1,
      rowId: "row:1",
      value: "界".repeat(30000),
    },
    { operation: "trim", column: 1, regex: ".*" },
    { operation: "evaluate", column: 1, code: "alert(1)" },
  ])
    expect(() =>
      readRecipe(JSON.stringify({ ...valid, steps: [step] })),
    ).toThrow("Recipe");
});

it("honors cancellation for an empty recipe without hashing or publishing a reset", async () => {
  const original = await source();
  const empty = { ...readRecipe(JSON.stringify(await recipe())), steps: [] };
  expect(await replayRecipe(empty, original, () => true)).toBeNull();
  expect(await replayRecipe(empty, original, () => false)).toEqual([]);
});

it("retains existing source digest bytes across Unicode, escapes, missing cells and batch boundaries", async () => {
  const original = await parseCsv(
    new Blob([
      "id,note\r\n" +
        Array.from({ length: 2001 }, (_, i) =>
          i % 2 ? `000${i},"é, ""quoted""\n界😀\\\t"` : `000${i}`,
        ).join("\r\n"),
    ]),
    { delimiter: ",", header: true },
  );
  const legacy = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(original)),
  );
  const expected = Array.from(new Uint8Array(legacy), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  expect(await sourceDigest(original)).toBe(expected);
  expect(original.rows[0]!.cells).toEqual(["0000"]);
  expect(original.rows.at(-1)!.rowId).toBe("row:2001");
});

it("lets queued UI events run during large source serialization, before submitting the digest", async () => {
  const original = {
    headers: ["id", "note"],
    rows: Array.from({ length: 2001 }, (_, i) => ({
      rowId: `row:${i + 1}`,
      sourceLine: i + 2,
      cells: [`000${i}`, "note"],
    })),
  };
  let eventHandled = false;
  const queued = setTimeout(() => {
    eventHandled = true;
  }, 0);
  const digest = crypto.subtle.digest.bind(crypto.subtle);
  const spy = vi
    .spyOn(crypto.subtle, "digest")
    .mockImplementation((...args) => {
      expect(eventHandled).toBe(true);
      return digest(...args);
    });
  try {
    await sourceDigest(original);
  } finally {
    clearTimeout(queued);
    spy.mockRestore();
  }
});

it("stops serialization before hashing when cancellation arrives between batches", async () => {
  const original = {
    headers: ["id"],
    rows: Array.from({ length: 2001 }, (_, i) => ({
      rowId: `row:${i + 1}`,
      sourceLine: i + 2,
      cells: [`000${i}`],
    })),
  };
  const spy = vi.spyOn(crypto.subtle, "digest");
  let cancelled = false;
  const queued = setTimeout(() => {
    cancelled = true;
  }, 0);
  try {
    await expect(sourceDigest(original, () => cancelled)).rejects.toMatchObject(
      { code: "CANCELLED" },
    );
    expect(spy).not.toHaveBeenCalled();
    await expect(sourceDigest(original, () => true)).rejects.toMatchObject({
      code: "CANCELLED",
    });
  } finally {
    clearTimeout(queued);
    spy.mockRestore();
  }
});
