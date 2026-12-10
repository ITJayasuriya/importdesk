import { expect, it } from "vitest";
import { readDestinationSchema, SCHEMA_BYTES } from "./destination-schema";

const field = {
  id: "identifier",
  label: "Identifier",
  type: "string",
  required: true,
  unique: true,
};
const schema = {
  version: 1,
  id: "inventory-v1",
  label: "Inventory",
  fields: [field],
};
const read = (value: unknown) => readDestinationSchema(JSON.stringify(value));
it("roundtrips every constrained type without normalizing labels or enum strings", () => {
  const value = {
    ...schema,
    fields: [
      ...["string", "integer", "decimal", "date"].map((type) => ({
        ...field,
        id: type,
        type,
      })),
      {
        ...field,
        id: "category",
        type: "enum",
        values: ["0001", "1", " Chair ", "chair"],
      },
    ],
  };
  expect(read(value)).toEqual(value);
  expect(read(JSON.parse(JSON.stringify(read(value))))).toEqual(value);
});
it("rejects unsupported versions, executable options and unknown properties with a path", () => {
  expect(() => read({ ...schema, version: 2 })).toThrow("version");
  for (const type of ["number", "datetime", "regex"])
    expect(() => read({ ...schema, fields: [{ ...field, type }] })).toThrow(
      "fields.0.type",
    );
  for (const extra of [
    { pattern: ".*" },
    { default: "0" },
    { coerce: true },
    { fetch: "https://example.com" },
  ])
    expect(() => read({ ...schema, fields: [{ ...field, ...extra }] })).toThrow(
      "fields.0",
    );
  expect(() => read({ ...schema, url: "https://example.com" })).toThrow("root");
  expect(() =>
    read({ ...schema, fields: [{ ...field, required: "yes" }] }),
  ).toThrow("required");
});
it("rejects ambiguous IDs, unusable enums, blank names and excessive dimensions", () => {
  expect(() => read({ ...schema, fields: [field, field] })).toThrow(
    "fields.1.id",
  );
  for (const id of ["", "Asset ID", "__proto__", "x".repeat(65)])
    expect(() => read({ ...schema, fields: [{ ...field, id }] })).toThrow("id");
  for (const values of [
    [],
    ["a", "a"],
    [""],
    [" \t"],
    ["x".repeat(1025)],
    Array.from({ length: 201 }, (_, i) => String(i)),
  ])
    expect(() =>
      read({ ...schema, fields: [{ ...field, type: "enum", values }] }),
    ).toThrow("values");
  expect(() => read({ ...schema, label: " \t" })).toThrow("label");
  expect(() => read({ ...schema, fields: [] })).toThrow("fields");
  expect(() =>
    read({
      ...schema,
      fields: Array.from({ length: 51 }, (_, i) => ({
        ...field,
        id: `field_${i}`,
      })),
    }),
  ).toThrow("fields");
});
it("bounds raw UTF-8 bytes before parsing and reports malformed JSON", () => {
  expect(() => readDestinationSchema("{")).toThrow("valid JSON");
  expect(() => readDestinationSchema(" ".repeat(SCHEMA_BYTES + 1))).toThrow(
    "256 KiB",
  );
  expect(() =>
    readDestinationSchema('"' + "界".repeat(SCHEMA_BYTES / 2) + '"'),
  ).toThrow("256 KiB");
  expect(() => read(null)).toThrow("root");
  expect(() =>
    read({ ...schema, fields: [{ ...field, values: ["x"] }] }),
  ).toThrow("fields.0");
});
