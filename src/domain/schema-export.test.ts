import { expect, it } from "vitest";
import Papa from "papaparse";
import { exportDestination } from "./export";
import { readDestinationSchema } from "./destination-schema";
import type { Source } from "./csv";

const { fields } = readDestinationSchema(
  JSON.stringify({
    version: 1,
    id: "prices",
    label: "Prices",
    fields: [
      { id: "sku", label: "SKU", type: "string", required: true, unique: true },
      {
        id: "price",
        label: "Price",
        type: "decimal",
        required: true,
        unique: false,
      },
      {
        id: "condition",
        label: "Condition",
        type: "enum",
        required: true,
        unique: false,
        values: ["New", "Used"],
      },
      {
        id: "note",
        label: "Note",
        type: "string",
        required: false,
        unique: false,
      },
    ],
  }),
);
const source: Source = {
  headers: ["condition", "price", "sku", "ignored"],
  rows: [
    {
      rowId: "row:1",
      sourceLine: 2,
      cells: ["New", "12345678901234567890.0010", "000123", "unused"],
    },
    { rowId: "row:2", sourceLine: 3, cells: ["used", "1e3", "000124"] },
    { rowId: "row:3", sourceLine: 4, cells: ["Used", "0.00", "=1"] },
  ],
};
const mapping = { sku: 2, price: 1, condition: 0, note: null };
const read = async (blob: Blob) =>
  Papa.parse<string[]>(await blob.text(), { skipEmptyLines: true }).data;

it("exports declared schema order, optional empty cells, lexical decimals and rejected originals", async () => {
  const original = structuredClone(source);
  await expect(
    exportDestination(
      source,
      fields,
      mapping,
      { mode: "raw", allowPartial: false },
      () => false,
    ),
  ).rejects.toThrow("Blocking issues");
  const result = await exportDestination(
    source,
    fields,
    mapping,
    { mode: "raw", allowPartial: true },
    () => false,
  );
  expect(result?.receipt).toMatchObject({
    total: 3,
    accepted: 2,
    rejected: 1,
    issueCount: 2,
    escapedCells: 0,
  });
  expect(await read(result!.clean)).toEqual([
    ["sku", "price", "condition", "note"],
    ["000123", "12345678901234567890.0010", "New", ""],
    ["=1", "0.00", "Used", ""],
  ]);
  const rejected = await read(result!.rejected);
  expect(rejected[0]).toEqual([
    "row_id",
    "source_line",
    "reason_codes",
    "original_cells_json",
    "sku",
    "price",
    "condition",
    "note",
  ]);
  expect(rejected[1]).toEqual([
    "row:2",
    "3",
    "price:DECIMAL_FORMAT;condition:ENUM_VALUE",
    JSON.stringify(source.rows[1]!.cells),
    "000124",
    "1e3",
    "used",
    "",
  ]);
  expect(result!.receipt.bytes).toBe(
    result!.clean.size + result!.rejected.size,
  );
  expect(source).toEqual(original);
});
it("applies the same explicit formula safety choice and discards cancelled custom exports", async () => {
  const result = await exportDestination(
    source,
    fields,
    mapping,
    { mode: "spreadsheet", allowPartial: true },
    () => false,
  );
  expect((await read(result!.clean))[2]![0]).toBe("'=1");
  expect(result!.receipt.escapedCells).toBe(1);
  expect(
    await exportDestination(
      source,
      fields,
      mapping,
      { mode: "raw", allowPartial: true },
      () => true,
    ),
  ).toBeNull();
});

it("keeps rejected report metadata distinct from custom destination IDs", async () => {
  const ids = ["row_id", "source_line", "reason_codes", "original_cells_json"];
  const { fields } = readDestinationSchema(
    JSON.stringify({
      version: 1,
      id: "metadata-collision",
      label: "Metadata collision",
      fields: ids.map((id) => ({
        id,
        label: id,
        type: "integer",
        required: true,
        unique: false,
      })),
    }),
  );
  const original = ["bad", "2", "3", "4"];
  const result = await exportDestination(
    {
      headers: ids,
      rows: [
        { rowId: "row:1", sourceLine: 2, cells: ["1", "2", "3", "4"] },
        { rowId: "row:2", sourceLine: 3, cells: original },
      ],
    },
    fields,
    Object.fromEntries(ids.map((id, index) => [id, index])),
    { mode: "raw", allowPartial: true },
    () => false,
  );
  expect(await read(result!.clean)).toEqual([ids, ["1", "2", "3", "4"]]);
  expect(await read(result!.rejected)).toEqual([
    [...ids.map((id) => `_${id}`), ...ids],
    [
      "row:2",
      "3",
      "row_id:INTEGER_FORMAT",
      JSON.stringify(original),
      ...original,
    ],
  ]);
});
