import { expect, it } from "vitest";
import { parseCsv } from "../domain/csv";
import { sourceDigest } from "../domain/recipe";
import { validateSnapshot } from "./session-snapshot";

async function fixture() {
  const original = new Blob(['id,note\n0001,"line one\nline two"\n0002,']);
  const options = { delimiter: "," as const, header: true };
  const source = await parseCsv(original, options);
  return {
    version: 1,
    originalName: "inventory.csv",
    original,
    options,
    recipe: {
      version: 2,
      destination: {
        version: 1,
        id: "stock",
        label: "Stock",
        fields: [
          {
            id: "id",
            label: "ID",
            type: "string",
            required: true,
            unique: true,
          },
          {
            id: "note",
            label: "Note",
            type: "string",
            required: false,
            unique: false,
          },
        ],
      },
      source: { headers: source.headers, digest: await sourceDigest(source) },
      mapping: { id: 0, note: 1 },
      steps: [
        { operation: "set-cell", column: 1, rowId: "row:2", value: "fixed" },
      ],
    },
    cursor: 0,
  };
}

it("validates original bytes, stable row selections and unapplied redo without changing strings", async () => {
  const value = await fixture();
  const restored = await validateSnapshot(value);
  expect(restored?.cursor).toBe(0);
  expect(restored?.recipe.steps).toEqual(value.recipe.steps);
  expect(await restored?.original.text()).toBe(await value.original.text());
  expect(value.recipe.steps[0]?.value).toBe("fixed");
});

it("rejects unsupported versions, cursors, oversized bytes and unknown envelope fields", async () => {
  const value = await fixture();
  for (const change of [
    { version: 2 },
    { cursor: 2 },
    { original: new Blob([new Uint8Array(20 * 1024 * 1024 + 1)]) },
    { extra: true },
    { options: { delimiter: "|", header: true } },
  ])
    await expect(validateSnapshot({ ...value, ...change })).rejects.toThrow();
});

it("rejects changed original cells even without targeted steps", async () => {
  const value = await fixture();
  value.recipe.steps = [];
  await expect(
    validateSnapshot({
      ...value,
      original: new Blob(["id,note\n9999,changed"]),
    }),
  ).rejects.toThrow("does not match");
});

it("rejects corrupt redo and source headers instead of dropping them", async () => {
  const value = await fixture();
  value.recipe.steps[0]!.rowId = "row:99";
  await expect(validateSnapshot(value)).rejects.toThrow("selected row");
  value.recipe.steps = [];
  value.recipe.source.headers = ["changed"];
  await expect(validateSnapshot(value)).rejects.toThrow("headers differ");
});

it("does no parsing for a pre-cancelled restore and stops replay on cancellation", async () => {
  expect(await validateSnapshot(null, () => true)).toBeNull();
  const value = await fixture();
  let calls = 0;
  expect(await validateSnapshot(value, () => ++calls > 4)).toBeNull();
});

it("restores pre-existing ragged-header snapshots with identical original header and digest bytes", async () => {
  const value = await fixture();
  value.original = new Blob(["id,note\n0001,A,0009\n0002,B,0009"]);
  const legacySource = {
    headers: ["id", "note"],
    rows: [
      { rowId: "row:1", sourceLine: 2, cells: ["0001", "A", "0009"] },
      { rowId: "row:2", sourceLine: 3, cells: ["0002", "B", "0009"] },
    ],
  };
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify(legacySource)),
  );
  const legacyDigest = Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  value.recipe.source = { headers: legacySource.headers, digest: legacyDigest };
  const restored = await validateSnapshot(value);
  expect(restored?.recipe.source).toEqual(value.recipe.source);
  expect(restored?.recipe.steps).toEqual(value.recipe.steps);
  expect(
    await sourceDigest(await parseCsv(value.original, value.options)),
  ).toBe(legacyDigest);
  expect(await restored?.original.text()).toBe(await value.original.text());
});
