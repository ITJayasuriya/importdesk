import { expect, it } from "vitest";
import Papa from "papaparse";
import { selectDuplicate, duplicatePage } from "./duplicates";
import { excludedRowIds, repairedRow } from "./repair";
import { validateInventory } from "./validation";
import { exportInventory } from "./export";
import { suggestMapping } from "./inventory";
const headers = [
  "asset_id",
  "label",
  "category",
  "location",
  "inspection_date",
  "quantity",
];
const mapping = suggestMapping(headers);
const source = (ids: string[]) => ({
  headers,
  rows: ids.map((id, i) => ({
    rowId: `row:${i + 1}`,
    sourceLine: i * 2 + 2,
    cells: [id, `Label ${i}`, "equipment", "Hall", "2026-02-01", "0", "extra"],
  })),
});
it("captures every exact-key member by stable ID, bounds examples and preserves originals", async () => {
  const data = source([...Array<string>(101).fill("0001"), "1", "0001 "]);
  const original = structuredClone(data);
  const selection = await selectDuplicate(data, 0, "row:51", () => false);
  expect(selection?.preview).toMatchObject({
    affected: 100,
    retained: { rowId: "row:51", sourceLine: 102 },
  });
  expect(selection?.preview.examples).toHaveLength(50);
  expect(selection?.step.excludedRowIds).toHaveLength(100);
  expect(selection?.step.excludedRowIds).not.toContain("row:51");
  const excluded = excludedRowIds([selection!.step]);
  expect(
    await duplicatePage(
      data,
      0,
      0,
      () => false,
      (row) => row,
      excluded,
    ),
  ).toMatchObject({ total: 0, groups: 0 });
  const result = await validateInventory(
    data,
    mapping,
    () => false,
    (row) => row,
    undefined,
    excluded,
  );
  expect(result).toMatchObject({
    total: 103,
    valid: 3,
    rejected: 100,
    excluded: 100,
    issueCount: 100,
  });
  expect(
    result?.examples.every((issue) => issue.code === "DUPLICATE_EXCLUDED"),
  ).toBe(true);
  expect(data).toEqual(original);
});
it("exports the retained row and every excluded original with conserved counts", async () => {
  const data = source(["0001", "0001", "1"]);
  const selection = await selectDuplicate(data, 0, "row:2", () => false);
  const excluded = excludedRowIds([selection!.step]);
  const options = { mode: "raw", allowPartial: true } as const;
  await expect(
    exportInventory(
      data,
      mapping,
      { ...options, allowPartial: false },
      () => false,
      (row) => row,
      excluded,
    ),
  ).rejects.toThrow("Blocking issues");
  const result = await exportInventory(
    data,
    mapping,
    options,
    () => false,
    (row) => row,
    excluded,
  );
  expect(result?.receipt).toMatchObject({
    total: 3,
    accepted: 2,
    rejected: 1,
    excluded: 1,
  });
  const clean = Papa.parse<string[]>(await result!.clean.text(), {
    skipEmptyLines: true,
  }).data;
  const rejected = Papa.parse<string[]>(await result!.rejected.text(), {
    skipEmptyLines: true,
  }).data;
  expect(clean.slice(1).map((row) => row[0])).toEqual(["0001", "1"]);
  expect(rejected[1]?.slice(0, 3)).toEqual([
    "row:1",
    "2",
    "asset_id:DUPLICATE_EXCLUDED",
  ]);
  expect(JSON.parse(rejected[1]![3]!)).toEqual(data.rows[0]!.cells);
});
it("uses effective keys, refuses invalid choices, and never widens captured scope after another repair", async () => {
  const data = source(["", "0001", "different"]);
  const steps = [{ column: 0, value: "0001" }];
  const selection = await selectDuplicate(
    data,
    0,
    "row:2",
    () => false,
    (row) => repairedRow(row, steps),
  );
  expect(selection?.step.excludedRowIds).toEqual(["row:1"]);
  expect(repairedRow(data.rows[0]!, [selection!.step])).toBe(data.rows[0]);
  for (const id of ["row:1", "row:3", "missing"])
    await expect(selectDuplicate(data, 0, id, () => false)).rejects.toThrow();
  await expect(selectDuplicate(data, -1, "row:2", () => false)).rejects.toThrow(
    "column",
  );
  await expect(
    selectDuplicate(
      data,
      0,
      "row:2",
      () => false,
      (row) => row,
      new Set(["row:2"]),
    ),
  ).rejects.toThrow("active");
  const many = source(Array<string>(1001).fill("0001"));
  for (const stop of [1, 2, 3]) {
    let calls = 0;
    expect(
      await selectDuplicate(many, 0, "row:501", () => ++calls === stop),
    ).toBeNull();
  }
});
