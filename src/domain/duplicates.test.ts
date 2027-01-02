import { expect, it } from "vitest";
import { duplicatePage, selectDuplicate } from "./duplicates";
import { repairedRow } from "./repair";
const source = (ids: (string | undefined)[]) => ({
  headers: ["asset_id", "label"],
  rows: ids.map((id, index) => ({
    rowId: `row:${index + 1}`,
    sourceLine: index * 2 + 2,
    cells: id === undefined ? [] : [id, `Label ${index}`],
  })),
});
it("pages all members beyond issue examples without merging exact string identifiers", async () => {
  const data = source([
    ...Array<string>(101).fill("0001"),
    "1",
    "0001 ",
    "",
    " ",
    undefined,
    "__proto__",
    "__proto__",
  ]);
  const original = structuredClone(data);
  const pages = [];
  for (const page of [0, 1, 2, 3])
    pages.push(await duplicatePage(data, 0, page, () => false));
  expect(pages.map((p) => p?.rows.length)).toEqual([50, 50, 3, 0]);
  expect(pages.every((p) => p?.total === 103 && p.groups === 2)).toBe(true);
  expect(pages.flatMap((p) => p!.rows.map((r) => r.rowId))).toEqual(
    [...data.rows.slice(0, 101), ...data.rows.slice(-2)].map((r) => r.rowId),
  );
  expect(pages[2]?.rows[0]).toMatchObject({
    rowId: "row:101",
    sourceLine: 202,
    cells: ["0001", "Label 100"],
  });
  expect(data).toEqual(original);
});
it("reviews effective repaired keys while retaining source row identity and originals", async () => {
  const data = source(["", "0001"]);
  expect(await duplicatePage(data, 0, 0, () => false)).toMatchObject({
    groups: 0,
    total: 0,
    rows: [],
  });
  const result = await duplicatePage(
    data,
    0,
    0,
    () => false,
    (row) => repairedRow(row, [{ column: 0, value: "0001" }]),
  );
  expect(result).toMatchObject({
    groups: 1,
    total: 2,
    rows: [{ rowId: "row:1", cells: ["0001", "Label 0"] }, { rowId: "row:2" }],
  });
  expect(data.rows[0]?.cells[0]).toBe("");
});
it("cancels both passes and refuses invalid page or column bounds", async () => {
  const data = source(Array<string>(1001).fill("0001"));
  for (const stopAt of [1, 4]) {
    let calls = 0;
    expect(
      await duplicatePage(data, 0, 0, () => ++calls === stopAt),
    ).toBeNull();
  }
  for (const page of [-1, 0.5, 2000, NaN])
    await expect(duplicatePage(data, 0, page, () => false)).rejects.toThrow(
      "page",
    );
  for (const column of [-1, 0.5, 2])
    await expect(duplicatePage(data, column, 0, () => false)).rejects.toThrow(
      "column",
    );
});

it("reviews and explicitly selects exact duplicates in an unnamed source column", async () => {
  const data = {
    headers: ["label"],
    rows: [
      { rowId: "row:1", sourceLine: 2, cells: ["A", "0001"] },
      { rowId: "row:2", sourceLine: 3, cells: ["B", "0001"] },
      { rowId: "row:3", sourceLine: 4, cells: ["C", "1"] },
    ],
  };
  expect(await duplicatePage(data, 1, 0, () => false)).toMatchObject({
    groups: 1,
    total: 2,
  });
  expect(await selectDuplicate(data, 1, "row:2", () => false)).toMatchObject({
    step: { column: 1, retainedRowId: "row:2", excludedRowIds: ["row:1"] },
  });
  expect(data.headers).toEqual(["label"]);
});
