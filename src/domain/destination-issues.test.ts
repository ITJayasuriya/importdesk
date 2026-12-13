import { expect, it } from "vitest";
import { destinationIssuePage } from "./issues";
import type { DestinationField } from "./destination-schema";
const fields: DestinationField[] = [
  {
    id: "serial",
    label: "Serial",
    type: "string",
    required: true,
    unique: true,
  },
  { id: "cost", label: "Cost", type: "decimal", required: true, unique: false },
  {
    id: "status",
    label: "Status",
    type: "enum",
    values: ["Ready"],
    required: true,
    unique: false,
  },
  { id: "note", label: "Note", type: "string", required: false, unique: false },
];
const mapping = { serial: 0, cost: 1, status: 2, note: null };
const source = {
  headers: ["serial", "cost", "status"],
  rows: Array.from({ length: 101 }, (_, i) => ({
    rowId: `row:${i + 1}`,
    sourceLine: i + 2,
    cells: [`000${i}`, "bad", "ready"],
  })),
};
it("pages custom decimal/enum issues with exact counts, filters and original values", async () => {
  const original = structuredClone(source);
  const pages = await Promise.all(
    [0, 1, 2, 3, 4, 5].map((page) =>
      destinationIssuePage(
        source,
        fields,
        mapping,
        page,
        { field: null, code: null },
        () => false,
      ),
    ),
  );
  expect(pages.map((page) => page?.issues.length)).toEqual([
    50, 50, 50, 50, 2, 0,
  ]);
  expect(pages[0]).toMatchObject({
    total: 202,
    byCode: { DECIMAL_FORMAT: 101, ENUM_VALUE: 101 },
  });
  expect(
    new Set(
      pages.flatMap((page) =>
        page!.issues.map((issue) => `${issue.rowId}:${issue.field}`),
      ),
    ).size,
  ).toBe(202);
  const filtered = await destinationIssuePage(
    source,
    fields,
    mapping,
    1,
    { field: "cost", code: "DECIMAL_FORMAT" },
    () => false,
    (row) => ({ ...row, cells: [row.cells[0]!, "1,5", "Ready"] }),
  );
  expect(filtered?.total).toBe(101);
  expect(filtered?.issues[0]).toMatchObject({
    rowId: "row:51",
    rawValue: "1,5",
    originalValue: "bad",
  });
  expect(filtered?.issues).toHaveLength(50);
  expect(source).toEqual(original);
});
it("keeps exclusions, missing optional fields and cancellation within canonical rules", async () => {
  const result = await destinationIssuePage(
    source,
    fields,
    mapping,
    0,
    { field: "serial", code: "DUPLICATE_EXCLUDED" },
    () => false,
    (row) => row,
    { field: "serial", rowIds: new Set(["row:1"]) },
  );
  expect(result).toMatchObject({
    total: 1,
    issues: [
      { rowId: "row:1", originalValue: "0000", code: "DUPLICATE_EXCLUDED" },
    ],
  });
  expect(
    await destinationIssuePage(
      source,
      fields,
      mapping,
      0,
      { field: null, code: null },
      () => true,
    ),
  ).toBeNull();
  await expect(
    destinationIssuePage(
      source,
      fields,
      mapping,
      0,
      { field: "unknown", code: null },
      () => false,
    ),
  ).rejects.toThrow("destination field");
  await expect(
    destinationIssuePage(
      source,
      fields,
      mapping,
      -1,
      { field: null, code: null },
      () => false,
    ),
  ).rejects.toThrow("nonnegative");
});
