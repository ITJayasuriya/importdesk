import { expect, it } from "vitest";
import Papa from "papaparse";
import { exportInventory, formulaRisk, EXPORT_BYTE_LIMIT } from "./export";
import { parseCsv, type Source } from "./csv";
import { suggestMapping } from "./inventory";
import { repairedRow } from "./repair";
const headers = [
  "asset_id",
  "label",
  "category",
  "location",
  "inspection_date",
  "quantity",
];
const mapping = suggestMapping(headers);
const source = (cells: string[][]): Source => ({
  headers,
  rows: cells.map((cells, i) => ({
    rowId: `row:${i + 1}`,
    sourceLine: i + 2,
    cells,
  })),
});
const valid = [
  "0001",
  'Lamp,"A"\nsecond line',
  "lighting",
  "Hall",
  "2026-02-01",
  "0",
];
const options = { mode: "raw", allowPartial: false } as const;
const read = async (blob: Blob) =>
  Papa.parse<string[]>(await blob.text(), { skipEmptyLines: true }).data;
it("round-trips exact strings and destination order without coercion or source mutation", async () => {
  const original = source([valid]);
  const result = await exportInventory(original, mapping, options, () => false);
  expect(result?.receipt).toMatchObject({
    total: 1,
    accepted: 1,
    rejected: 0,
    escapedCells: 0,
  });
  expect(await read(result!.clean)).toEqual([headers, valid]);
  const parsed = await parseCsv(result!.clean, {
    delimiter: ",",
    header: true,
  });
  expect(parsed.rows[0]?.cells).toEqual(valid);
  expect(original.rows[0]?.cells).toEqual(valid);
  expect(result!.receipt.bytes).toBe(
    result!.clean.size + result!.rejected.size,
  );
});
it("blocks unresolved rows by default and accounts for every duplicate beyond example limits", async () => {
  const original = source([
    valid,
    ...Array.from({ length: 60 }, () => [
      "dup",
      "",
      "x",
      "x",
      "01/02/2026",
      "1.0",
    ]),
  ]);
  await expect(
    exportInventory(original, mapping, options, () => false),
  ).rejects.toThrow("Blocking issues");
  const result = await exportInventory(
    original,
    mapping,
    { ...options, allowPartial: true },
    () => false,
  );
  expect(result?.receipt).toMatchObject({
    total: 61,
    accepted: 1,
    rejected: 60,
    issueCount: 240,
  });
  const report = await read(result!.rejected);
  expect(report).toHaveLength(61);
  expect(report[1]?.[2]).toContain("asset_id:DUPLICATE_ID");
  expect(JSON.parse(report[1]![3]!)).toEqual(original.rows[1]!.cells);
  expect(report.at(-1)?.[0]).toBe("row:61");
  expect(await read(result!.clean)).toHaveLength(2);
});
it("exports repaired values using positional mapping but retains rejected originals and extra cells", async () => {
  const original = source([
    ["0001", "", "x", "Hall", "01/02/2026", "1", "extra"],
  ]);
  const steps = [
    { column: 1, value: "Spare" },
    { column: 4, format: "DD/MM/YYYY" as const },
  ];
  const result = await exportInventory(
    original,
    mapping,
    options,
    () => false,
    (row) => repairedRow(row, steps),
  );
  expect((await read(result!.clean))[1]).toEqual([
    "0001",
    "Spare",
    "x",
    "Hall",
    "2026-02-01",
    "1",
  ]);
  const reordered = { ...mapping, label: 3, location: 1 };
  const remapped = await exportInventory(
    source([valid]),
    reordered,
    options,
    () => false,
  );
  expect((await read(remapped!.clean))[1]?.[1]).toBe("Hall");
  expect(original.rows[0]!.cells[1]).toBe("");
});
it("protects formula triggers, leading controls and locale variants with visible bounded changes; raw is exact", async () => {
  const attacks = [
    "=1",
    "+1",
    "-1",
    "@SUM(1)",
    " \t=1",
    "\r1",
    "\n1",
    "\u0000x",
    "  ＝1",
    "＋1",
    "－1",
    "＠x",
  ];
  for (const attack of attacks) expect(formulaRisk(attack)).toBe(true);
  expect(formulaRisk("000123")).toBe(false);
  expect(formulaRisk('x,\"=1')).toBe(false);
  const original = source(
    attacks.map((label, i) => [
      `00${i}`,
      label,
      "x",
      "Hall",
      "2026-02-01",
      "-1",
    ]),
  );
  const result = await exportInventory(
    original,
    mapping,
    { ...options, mode: "spreadsheet" },
    () => false,
  );
  expect(result!.receipt.escapedCells).toBe(attacks.length * 2);
  expect((await read(result!.clean)).slice(1).map((row) => row[1])).toEqual(
    attacks.map((a) => "'" + a),
  );
  expect(result!.receipt.safetyExamples[0]).toEqual({
    before: "=1",
    after: "'=1",
  });
  const raw = await exportInventory(original, mapping, options, () => false);
  expect((await read(raw!.clean)).slice(1).map((row) => row[1])).toEqual(
    attacks,
  );
});
it("preserves short rejected rows and produces header-only clean output when all fail", async () => {
  const result = await exportInventory(
    source([["0001"]]),
    mapping,
    { ...options, allowPartial: true },
    () => false,
  );
  expect(await read(result!.clean)).toEqual([headers]);
  expect(JSON.parse((await read(result!.rejected))[1]![3]!)).toEqual(["0001"]);
  expect(result!.receipt).toMatchObject({ accepted: 0, rejected: 1 });
});
it("rejects invalid mapping, cancellation and bounded-output overflow without publishing partial artifacts", async () => {
  await expect(
    exportInventory(
      source([valid]),
      { ...mapping, label: 0 },
      options,
      () => false,
    ),
  ).rejects.toThrow("mapped more than once");
  expect(
    await exportInventory(source([valid]), mapping, options, () => true),
  ).toBeNull();
  const huge = source(
    Array.from({ length: 700 }, (_, i) => [
      String(i),
      "x".repeat(65536),
      ...valid.slice(2),
    ]),
  );
  await expect(
    exportInventory(huge, mapping, options, () => false),
  ).rejects.toThrow("40 MiB");
  expect(EXPORT_BYTE_LIMIT).toBe(40 * 1024 * 1024);
});
it("discards cancelled validation before creating downloads and bounds safety examples", async () => {
  const original = source(
    Array.from({ length: 1100 }, (_, i) => [
      String(i),
      "=1",
      ...valid.slice(2),
    ]),
  );
  let visits = 0;
  let cancelled = false;
  const result = await exportInventory(
    original,
    mapping,
    options,
    () => cancelled,
    (row) => {
      visits++;
      if (visits === 1600) cancelled = true;
      return row;
    },
  );
  expect(result).toBeNull();
  expect(visits).toBeGreaterThanOrEqual(1600);
  expect(visits).toBeLessThan(original.rows.length * 2);
  const safe = await exportInventory(
    original,
    mapping,
    { ...options, mode: "spreadsheet" },
    () => false,
  );
  expect(safe!.receipt.escapedCells).toBe(1100);
  expect(safe!.receipt.safetyExamples).toHaveLength(50);
});
