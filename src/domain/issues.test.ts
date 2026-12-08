import { expect, it } from "vitest";
import { issuePage } from "./issues";
import { INVENTORY_FIELDS, suggestMapping } from "./inventory";
const headers = INVENTORY_FIELDS.map(({ id }) => id);
const mapping = suggestMapping(headers);
const source = {
  headers,
  rows: Array.from({ length: 101 }, (_, i) => ({
    rowId: `row:${i + 1}`,
    sourceLine: i + 3,
    cells: [`000${i}`, "A", "x", "x", "01/02/2026", "bad"],
  })),
};
const all = { field: null, code: null };
it("pages all issues in stable source/rule order with exact totals and original values", async () => {
  const snapshot = structuredClone(source);
  const pages = await Promise.all(
    [0, 1, 2, 3, 4, 5].map((p) =>
      issuePage(source, mapping, p, all, () => false),
    ),
  );
  expect(pages.map((p) => p?.issues.length)).toEqual([50, 50, 50, 50, 2, 0]);
  expect(pages[0]).toMatchObject({
    total: 202,
    byCode: { DATE_FORMAT: 101, INTEGER_FORMAT: 101 },
  });
  const keys = pages.flatMap((p) =>
    p!.issues.map((i) => `${i.rowId}:${i.field}`),
  );
  expect(new Set(keys).size).toBe(202);
  expect(pages[4]?.issues[0]).toMatchObject({
    rowId: "row:101",
    sourceLine: 103,
    rawValue: "01/02/2026",
    originalValue: "01/02/2026",
  });
  expect(source).toEqual(snapshot);
});
it("combines exact field/rule filters, repairs and explicit exclusions without losing provenance", async () => {
  const result = await issuePage(
    source,
    mapping,
    1,
    { field: "quantity", code: "INTEGER_FORMAT" },
    () => false,
    (row) => ({ ...row, cells: [...row.cells.slice(0, 5), "1.5"] }),
    new Set(["row:1"]),
  );
  expect(result).toMatchObject({
    total: 100,
    byCode: { DUPLICATE_EXCLUDED: 1, INTEGER_FORMAT: 100 },
  });
  expect(result?.issues).toHaveLength(50);
  expect(result?.issues[0]).toMatchObject({
    rowId: "row:52",
    rawValue: "1.5",
    originalValue: "bad",
  });
  expect(
    await issuePage(
      source,
      mapping,
      0,
      { field: "label", code: "DATE_FORMAT" },
      () => false,
    ),
  ).toMatchObject({ total: 0, issues: [] });
});
it("does not publish partial pages on cancellation and preserves missing versus empty", async () => {
  expect(await issuePage(source, mapping, 0, all, () => true)).toBeNull();
  const result = await issuePage(
    { headers, rows: [{ rowId: "row:1", sourceLine: 2, cells: ["0001", ""] }] },
    mapping,
    0,
    all,
    () => false,
  );
  expect(result?.issues[0]).toMatchObject({
    field: "label",
    code: "REQUIRED_EMPTY",
    originalValue: "",
  });
  expect(result?.issues[1]).toMatchObject({
    field: "category",
    code: "REQUIRED_MISSING",
    originalValue: null,
  });
});
