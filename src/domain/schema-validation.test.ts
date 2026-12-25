import { expect, it } from "vitest";
import { readDestinationSchema } from "./destination-schema";
import { validateDestination } from "./schema-validation";
import { suggestDestinationMapping } from "./schema-mapping";
import type { Source } from "./csv";

const schema = readDestinationSchema(
  JSON.stringify({
    version: 1,
    id: "orders",
    label: "Orders",
    fields: [
      { id: "id", label: "ID", type: "string", required: true, unique: true },
      {
        id: "email",
        label: "Email",
        type: "string",
        required: false,
        unique: true,
      },
      {
        id: "cost",
        label: "Cost",
        type: "decimal",
        required: true,
        unique: false,
      },
      {
        id: "state",
        label: "State",
        type: "enum",
        values: ["New", "Used"],
        required: true,
        unique: false,
      },
      { id: "day", label: "Day", type: "date", required: false, unique: false },
    ],
  }),
);
const headers = schema.fields.map(({ id }) => id);
const mapping = suggestDestinationMapping(schema.fields, headers);
const source = (cells: string[][]): Source => ({
  headers,
  rows: cells.map((cells, i) => ({
    rowId: `row:${i + 1}`,
    sourceLine: i + 2,
    cells,
  })),
});
const run = (data: Source) =>
  validateDestination(data, schema.fields, mapping, () => false);

it("counts overlapping unique constraints per field while rejecting each row once", async () => {
  const data = source([
    ["0001", "A", "12345678901234567890.0010", "New"],
    ["0001", "B", "-0.00", "Used"],
    ["1", "A", "0", "New"],
    ["0001 ", "a", "1.00", "New"],
  ]);
  const original = structuredClone(data);
  expect(await run(data)).toMatchObject({
    total: 4,
    valid: 1,
    rejected: 3,
    issueCount: 4,
    byField: { id: 2, email: 2, cost: 0, state: 0, day: 0 },
    examples: [
      { rowId: "row:1", field: "id", code: "DUPLICATE_ID" },
      { rowId: "row:1", field: "email", code: "DUPLICATE_ID" },
      { rowId: "row:2", field: "id", code: "DUPLICATE_ID" },
      { rowId: "row:3", field: "email", code: "DUPLICATE_ID" },
    ],
  });
  expect(data).toEqual(original);
});
it("skips blank optional unique cells and permits an entirely unmapped optional field", async () => {
  const data = source([
    ["01", "", "0", "New"],
    ["02", " \t", "0.00", "Used"],
  ]);
  expect(await run(data)).toMatchObject({ valid: 2, issueCount: 0 });
  expect(
    await validateDestination(
      data,
      schema.fields,
      { ...mapping, email: null, day: null },
      () => false,
    ),
  ).toMatchObject({ valid: 2, issueCount: 0 });
});
it("uses canonical decimal, enum and date rules without coercion or double-reporting", async () => {
  expect(
    await run(
      source([
        ["01", "", "01.0", "new", "01/02/2026"],
        ["02", "", "1e3", "New", "2026-02-29"],
        ["03", "", "", " "],
      ]),
    ),
  ).toMatchObject({
    rejected: 3,
    issueCount: 7,
    examples: [
      { field: "cost", code: "DECIMAL_FORMAT" },
      { field: "state", code: "ENUM_VALUE" },
      { field: "day", code: "DATE_FORMAT" },
      { field: "cost", code: "DECIMAL_FORMAT" },
      { field: "day", code: "DATE_INVALID" },
      { field: "cost", code: "REQUIRED_EMPTY" },
      { field: "state", code: "REQUIRED_EMPTY" },
    ],
  });
});
it("validates repaired values and removes excluded rows from all unique constraints", async () => {
  const data = source([
    ["01", "A", "0", "New"],
    ["02", "A", "0", "New"],
  ]);
  const original = structuredClone(data);
  expect(
    await validateDestination(
      data,
      schema.fields,
      mapping,
      () => false,
      (row) =>
        row.rowId === "row:2"
          ? { ...row, cells: ["01", ...row.cells.slice(1)] }
          : row,
      undefined,
      { field: "id", rowIds: new Set(["row:2"]) },
    ),
  ).toMatchObject({
    valid: 1,
    rejected: 1,
    excluded: 1,
    issueCount: 1,
    examples: [{ field: "id", code: "DUPLICATE_EXCLUDED", rawValue: "01" }],
  });
  expect(data).toEqual(original);
  await expect(
    validateDestination(
      data,
      schema.fields,
      mapping,
      () => false,
      undefined,
      undefined,
      { field: "cost", rowIds: new Set(["row:2"]) },
    ),
  ).rejects.toThrow("unique destination");
});
it("bounds examples, visits every row, and cancels either pass without a partial result", async () => {
  const data = source(
    Array.from({ length: 1001 }, () => ["01", "A", "0", "New"]),
  );
  let visited = 0;
  const result = await validateDestination(
    data,
    schema.fields,
    mapping,
    () => false,
    undefined,
    () => visited++,
  );
  expect(result).toMatchObject({
    total: 1001,
    valid: 0,
    rejected: 1001,
    issueCount: 2002,
  });
  expect(result?.examples).toHaveLength(50);
  expect(visited).toBe(1001);
  for (const stop of [1, 2, 3, 4]) {
    let yields = 0;
    expect(
      await validateDestination(
        data,
        schema.fields,
        mapping,
        () => ++yields === stop,
      ),
    ).toBeNull();
  }
});
it("rejects incomplete mapping before processing and handles no unique fields", async () => {
  const data = source([["01", "A", "0", "New"]]);
  await expect(
    validateDestination(
      data,
      schema.fields,
      { ...mapping, cost: null },
      () => false,
    ),
  ).rejects.toThrow("choose");
  const fields = schema.fields.map((field) => ({ ...field, unique: false }));
  expect(
    await validateDestination(data, fields, mapping, () => false),
  ).toMatchObject({ valid: 1, issueCount: 0 });
  expect(await run(source([]))).toMatchObject({
    total: 0,
    valid: 0,
    rejected: 0,
    issueCount: 0,
    examples: [],
  });
});

it("discards cancellation during the final visitor and on an empty source", async () => {
  let cancelled = false;
  expect(
    await validateDestination(
      source([["01", "A", "0", "New"]]),
      schema.fields,
      mapping,
      () => cancelled,
      undefined,
      () => {
        cancelled = true;
      },
    ),
  ).toBeNull();
  expect(
    await validateDestination(source([]), schema.fields, mapping, () => true),
  ).toBeNull();
});
