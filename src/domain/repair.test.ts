import { validateInventory } from "./validation";
import { expect, it } from "vitest";
import { convertedDate, fillStep, previewRepair, repairedRow } from "./repair";
import { suggestMapping } from "./inventory";
import type { Source } from "./csv";
const source: Source = {
  headers: [
    "asset_id",
    "label",
    "category",
    "location",
    "inspection_date",
    "quantity",
  ],
  rows: [
    {
      rowId: "a",
      sourceLine: 2,
      cells: ["0001", "  ", "x", "Hall", "01/02/2026", "0"],
    },
    {
      rowId: "b",
      sourceLine: 3,
      cells: ["0002", "Chair", "x", "Hall", "01/02/2026", "1"],
    },
    { rowId: "c", sourceLine: 4, cells: ["0003"] },
  ],
};
const mapping = suggestMapping(source.headers);
it("previews exact empty and absent changes; applies deterministically without touching original identifiers/dates", async () => {
  const original = structuredClone(source);
  const step = fillStep(source, mapping, "label", "Spare");
  const preview = await previewRepair(source, [], step, () => false);
  expect(preview).toMatchObject({
    affected: 2,
    examples: [
      { rowId: "a", before: "  ", after: "Spare" },
      { rowId: "c", before: null },
    ],
  });
  const view = (row: Source["rows"][number]) => repairedRow(row, [step]);
  expect(view(source.rows[0]!)).toMatchObject({
    rowId: "a",
    cells: ["0001", "Spare", "x", "Hall", "01/02/2026", "0"],
  });
  expect(view(source.rows[1]!)).toBe(source.rows[1]);
  expect(
    await validateInventory(source, mapping, () => false, view),
  ).toMatchObject({ total: 3, valid: 0, rejected: 3 });
  expect(await previewRepair(source, [step], step, () => false)).toMatchObject({
    affected: 0,
  });
  expect(source).toEqual(original);
});
it("enforces mapping, replacement byte limits and cancellation; caps examples", async () => {
  expect(() => fillStep(source, mapping, "label", " \t")).toThrow("non-empty");
  expect(() => fillStep(source, mapping, "label", "é".repeat(32769))).toThrow(
    "64 KiB",
  );
  expect(() =>
    fillStep(source, { ...mapping, label: 0 }, "label", "x"),
  ).toThrow("more than once");
  const large = {
    ...source,
    rows: Array.from({ length: 1001 }, (_, i) => ({
      rowId: `row:${i}`,
      sourceLine: i + 2,
      cells: [],
    })),
  };
  expect(
    await previewRepair(large, [], { column: 1, value: "x" }, () => false),
  ).toMatchObject({ affected: 1001, examples: expect.any(Array) });
  expect(
    (await previewRepair(large, [], { column: 1, value: "x" }, () => false))
      ?.examples,
  ).toHaveLength(50);
  expect(
    await previewRepair(large, [], { column: 1, value: "x" }, () => true),
  ).toBeNull();
});

it("filling a later absent field preserves absence of intermediate columns", () => {
  const row = source.rows[2]!;
  const current = repairedRow(row, [{ column: 5, value: "0" }]);
  expect(current.cells[1]).toBeUndefined();
  expect(current.cells[4]).toBeUndefined();
  expect(current.cells[5]).toBe("0");
  expect(row.cells).toEqual(["0003"]);
});

it("converts only explicitly declared, exact valid calendar dates without guessing or rollover", () => {
  expect(convertedDate("01/02/2026", "DD/MM/YYYY")).toBe("2026-02-01");
  expect(convertedDate("01/02/2026", "MM/DD/YYYY")).toBe("2026-01-02");
  expect(convertedDate("29/02/2000", "DD/MM/YYYY")).toBe("2000-02-29");
  for (const raw of [
    "29/02/1900",
    "31/04/2026",
    "00/01/2026",
    "01/01/0000",
    "1/2/2026",
    " 01/02/2026",
    "2026-02-01",
    "",
    "=1+2",
  ]) {
    expect(convertedDate(raw, "DD/MM/YYYY")).toBeNull();
  }
});
it("date preview and ordered application agree, preserve originals and remain idempotent", async () => {
  const step = { column: 4, format: "DD/MM/YYYY" as const };
  const original = structuredClone(source);
  expect(await previewRepair(source, [], step, () => false)).toMatchObject({
    affected: 2,
    examples: [
      { rowId: "a", before: "01/02/2026", after: "2026-02-01" },
      { rowId: "b", after: "2026-02-01" },
    ],
  });
  expect(repairedRow(source.rows[0]!, [step]).cells[4]).toBe("2026-02-01");
  expect(await previewRepair(source, [step], step, () => false)).toMatchObject({
    affected: 0,
  });
  expect(await previewRepair(source, [], step, () => true)).toBeNull();
  const fill = fillStep(source, mapping, "inspection_date", "02/03/2026");
  expect(repairedRow(source.rows[2]!, [fill, step]).cells[4]).toBe(
    "2026-03-02",
  );
  expect(repairedRow(source.rows[2]!, [step, fill]).cells[4]).toBe(
    "02/03/2026",
  );
  expect(source).toEqual(original);
});

it("previews ordered explicit transforms without coercion, missing-cell creation or source mutation", async () => {
  const original = structuredClone(source);
  const trim = { operation: "trim" as const, column: 1 };
  const map = {
    operation: "map-value" as const,
    column: 1,
    from: "",
    to: "0007",
  };
  const edit = {
    operation: "set-cell" as const,
    column: 1,
    rowId: "b",
    value: "",
  };
  expect(await previewRepair(source, [], trim, () => false)).toMatchObject({
    affected: 1,
    examples: [{ rowId: "a", before: "  ", after: "" }],
  });
  expect(await previewRepair(source, [trim], map, () => false)).toMatchObject({
    affected: 1,
    examples: [{ rowId: "a", before: "", after: "0007" }],
  });
  expect(
    await previewRepair(source, [trim, map], edit, () => false),
  ).toMatchObject({
    affected: 1,
    examples: [{ rowId: "b", before: "Chair", after: "" }],
  });
  expect(repairedRow(source.rows[0]!, [trim, map, edit]).cells[1]).toBe("0007");
  expect(repairedRow(source.rows[1]!, [trim, map, edit]).cells[1]).toBe("");
  expect(repairedRow(source.rows[2]!, [trim, map, edit])).toBe(source.rows[2]);
  expect(repairedRow(source.rows[0]!, [map, trim]).cells[1]).toBe("");
  expect(await previewRepair(source, [], edit, () => true)).toBeNull();
  expect(source).toEqual(original);
});
