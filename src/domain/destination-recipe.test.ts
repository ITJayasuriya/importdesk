import { expect, it } from "vitest";
import Papa from "papaparse";
import { parseCsv } from "./csv";
import {
  readDestinationRecipe,
  readRecipe,
  replayDestinationRecipe,
  sourceDigest,
} from "./recipe";
import { repairedRow, excludedRowIds } from "./repair";
import { exportDestination } from "./export";

async function fixture() {
  const source = await parseCsv(
    new Blob([
      "sku,serial,received,expires,price,state,ignored\n0001,S1,01/02/2026,03/04/2027,12345678901234567890.0010, new ,untouched\n0001,S2,2026-02-01,2027-03-04,0.00,Used,extra\n0002,S1,2026-02-01,2027-03-04,000.00,Used,extra",
    ]),
    { delimiter: ",", header: true },
  );
  const fields = [
    { id: "sku", type: "string", unique: true },
    { id: "serial", type: "string", unique: true },
    { id: "received", type: "date", unique: false },
    { id: "expires", type: "date", unique: false },
    { id: "price", type: "decimal", unique: false },
    { id: "state", type: "enum", unique: false, values: ["New", "Used"] },
    { id: "note", type: "string", unique: false },
  ].map((field) => ({
    ...field,
    label: field.id,
    required: field.id !== "note",
  }));
  const recipe = readDestinationRecipe(
    JSON.stringify({
      version: 2,
      destination: { version: 1, id: "stock", label: "Stock", fields },
      source: { headers: source.headers, digest: await sourceDigest(source) },
      mapping: {
        sku: 0,
        serial: 1,
        received: 2,
        expires: 3,
        price: 4,
        state: 5,
        note: null,
      },
      steps: [
        { operation: "trim", column: 5 },
        { operation: "map-value", column: 5, from: "new", to: "New" },
        { column: 2, format: "DD/MM/YYYY" },
        { column: 3, format: "MM/DD/YYYY" },
        { column: 0, retainedRowId: "row:1", excludedRowIds: ["row:2"] },
        { column: 1, retainedRowId: "row:1", excludedRowIds: ["row:3"] },
      ],
    }),
  );
  return { source, recipe };
}

it("replays exact destination rules, ordered repairs and selections on multiple unique/date fields", async () => {
  const { source, recipe } = await fixture();
  const original = structuredClone(source);
  const steps = await replayDestinationRecipe(recipe, source, () => false);
  expect(
    await replayDestinationRecipe(
      readDestinationRecipe(JSON.stringify(recipe)),
      source,
      () => false,
    ),
  ).toEqual(steps);
  expect(steps).toEqual(recipe.steps);
  const result = await exportDestination(
    source,
    recipe.destination.fields,
    recipe.mapping,
    { mode: "raw", allowPartial: true },
    () => false,
    (row) => repairedRow(row, steps!),
    new Map(
      [...excludedRowIds(steps!)].map((rowId) => [rowId, "sku"] as const),
    ),
  );
  expect(result?.receipt).toMatchObject({
    total: 3,
    accepted: 1,
    rejected: 2,
    excluded: 2,
  });
  expect(
    Papa.parse<string[]>(await result!.clean.text(), { skipEmptyLines: true })
      .data,
  ).toEqual([
    ["sku", "serial", "received", "expires", "price", "state", "note"],
    [
      "0001",
      "S1",
      "2026-02-01",
      "2027-03-04",
      "12345678901234567890.0010",
      "New",
      "",
    ],
  ]);
  expect(source).toEqual(original);
  // Inventory UI must reject V2 until schema selection is integrated end to end.
  expect(() => readRecipe(JSON.stringify(recipe))).toThrow("Recipe");
});

it("rejects executable extras, schema drift, incomplete/unknown mapping keys and oversized embedded schemas", async () => {
  const { recipe } = await fixture();
  const { destination, mapping } = recipe;
  for (const bad of [
    { ...recipe, version: 3 },
    { ...recipe, code: "alert(1)" },
    { ...recipe, mapping: { ...mapping, extra: 6 } },
    { ...recipe, mapping: { sku: 0 } },
    {
      ...recipe,
      destination: {
        ...destination,
        fields: [...destination.fields, destination.fields[0]],
      },
    },
    {
      ...recipe,
      destination: {
        ...destination,
        fields: destination.fields.map((field) => ({ ...field, regex: ".*" })),
      },
    },
  ])
    expect(() => readDestinationRecipe(JSON.stringify(bad))).toThrow("Recipe");
  expect(() =>
    readDestinationRecipe(
      JSON.stringify({
        ...recipe,
        destination: {
          ...destination,
          fields: [
            {
              id: "large",
              label: "Large",
              type: "enum",
              required: true,
              unique: false,
              values: Array.from(
                { length: 200 },
                (_, i) => `${i}${"界".repeat(1000)}`,
              ),
            },
          ],
        },
        mapping: { large: 0 },
      }),
    ),
  ).toThrow("destination: Schema exceeds 256 KiB");
});

it("checks mapping and transform scope against embedded types and unique rules", async () => {
  const { source, recipe } = await fixture();
  for (const steps of [
    [{ column: 4, format: "DD/MM/YYYY" }],
    [{ column: 5, retainedRowId: "row:1", excludedRowIds: ["row:2"] }],
    [{ operation: "trim", column: 6 }],
    [{ column: 6, value: "Filled" }],
    [{ operation: "set-cell", column: 1, rowId: "row:99", value: "S9" }],
  ])
    await expect(
      replayDestinationRecipe(
        readDestinationRecipe(JSON.stringify({ ...recipe, steps })),
        source,
        () => false,
      ),
    ).rejects.toThrow("steps.0");
  for (const mapping of [
    { ...recipe.mapping, sku: null },
    { ...recipe.mapping, note: 0 },
    { ...recipe.mapping, note: 49 },
  ])
    await expect(
      replayDestinationRecipe({ ...recipe, mapping }, source, () => false),
    ).rejects.toThrow();
  // The schema ID alone cannot grant a string column permission to convert dates.
  const destination = structuredClone(recipe.destination);
  destination.fields[2] = {
    id: "received",
    label: "Received",
    type: "string",
    required: true,
    unique: false,
  };
  await expect(
    replayDestinationRecipe({ ...recipe, destination }, source, () => false),
  ).rejects.toThrow("date destination");
});

it("preserves source identity, reusable bulk steps, and cooperative cancellation without mutation", async () => {
  const { source, recipe } = await fixture();
  const changed = structuredClone(source);
  changed.rows[0]!.cells[0] = "0009";
  await expect(
    replayDestinationRecipe(recipe, changed, () => false),
  ).rejects.toThrow("identical original");
  const reusable = { ...recipe, steps: recipe.steps.slice(0, 4) };
  expect(
    await replayDestinationRecipe(reusable, changed, () => false),
  ).toHaveLength(4);
  expect(
    await replayDestinationRecipe({ ...recipe, steps: [] }, source, () => true),
  ).toBeNull();
  let checks = 0;
  expect(
    await replayDestinationRecipe(reusable, source, () => ++checks >= 3),
  ).toBeNull();
  expect(source.rows[0]!.cells[5]).toBe(" new ");
});
