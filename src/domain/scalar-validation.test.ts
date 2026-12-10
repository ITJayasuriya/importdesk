import { expect, it } from "vitest";
import { scalarIssue } from "./scalar-validation";
import type { DestinationField } from "./destination-schema";
import { INVENTORY_FIELDS } from "./inventory";
import { readDestinationSchema } from "./destination-schema";
const base = { id: "value", label: "Value", required: true, unique: false };
it("validates decimal strings lexically without floating-point coercion", () => {
  const field = { ...base, type: "decimal" } as const;
  for (const value of [
    "0",
    "-0",
    "1.00",
    "-0.0010",
    "99999999999999999999999999.00001",
  ])
    expect(scalarIssue(field, value)).toBeNull();
  for (const value of [
    "01",
    "01.2",
    ".2",
    "1.",
    "+1",
    " 1",
    "1e3",
    "1,2",
    "NaN",
    "Infinity",
    "1\n",
    "１.２",
  ])
    expect(scalarIssue(field, value)).toBe("DECIMAL_FORMAT");
});
it("matches enums using exact strings and keeps optional/missing/empty distinct", () => {
  const field: DestinationField = {
    ...base,
    type: "enum",
    values: ["0001", " Chair "],
  };
  expect(scalarIssue(field, "0001")).toBeNull();
  expect(scalarIssue(field, " Chair ")).toBeNull();
  for (const value of ["1", "chair", "Chair"])
    expect(scalarIssue(field, value)).toBe("ENUM_VALUE");
  for (const type of [
    "string",
    "integer",
    "decimal",
    "date",
    "enum",
  ] as const) {
    const definition: DestinationField = { ...base, type, values: ["a"] };
    expect(scalarIssue(definition, undefined)).toBe("REQUIRED_MISSING");
    expect(scalarIssue(definition, " \t")).toBe("REQUIRED_EMPTY");
    expect(
      scalarIssue({ ...definition, required: false }, undefined),
    ).toBeNull();
    expect(scalarIssue({ ...definition, required: false }, "")).toBeNull();
  }
});
it("keeps inventory definitions compatible with schema-v1 and preserves input strings", () => {
  const fields = INVENTORY_FIELDS.map(
    ({ id, label, type, required, unique }) => ({
      id,
      label,
      type,
      required,
      unique,
    }),
  );
  expect(
    readDestinationSchema(
      JSON.stringify({
        version: 1,
        id: "inventory-v1",
        label: "Inventory",
        fields,
      }),
    ).fields,
  ).toEqual(fields);
  const values = [
    "000123",
    "01/02/2026",
    "99999999999999999999999",
    "<script>alert(1)</script>",
  ];
  const original = [...values];
  expect(scalarIssue({ ...base, type: "string" }, values[0])).toBeNull();
  expect(scalarIssue({ ...base, type: "date" }, values[1])).toBe("DATE_FORMAT");
  expect(scalarIssue({ ...base, type: "integer" }, values[2])).toBeNull();
  expect(scalarIssue({ ...base, type: "string" }, values[3])).toBeNull();
  expect(values).toEqual(original);
});
