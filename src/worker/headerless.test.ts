import { expect, it } from "vitest";
import Papa from "papaparse";
import { createHandler } from "./handler";
import type { Reply } from "./protocol";

it.each([false, true])(
  "repairs, exports and restores late columns without padding originals with headers=%j",
  async (header) => {
    const replies: Reply[] = [];
    const handle = createHandler((reply) => replies.push(reply));
    const identity = {
      sessionId: "headerless",
      requestId: "import",
      revision: 0,
    };
    const mapping = {
      asset_id: 0,
      label: 1,
      category: 2,
      location: 3,
      inspection_date: 4,
      quantity: 5,
    };
    const physicalHeaders = [
      "asset_id",
      "label",
      "category",
      "location",
      "inspection_date",
    ];
    const csv =
      (header ? physicalHeaders.join(",") + "\r\n" : "") +
      "0001,A,x,x,2026-02-01\r\n0002,B,x,x,2026-02-01,2\r\n";
    const originals = [
      ["0001", "A", "x", "x", "2026-02-01"],
      ["0002", "B", "x", "x", "2026-02-01", "2"],
    ];
    await handle({
      ...identity,
      type: "IMPORT",
      file: new File([csv], "headerless.csv"),
      options: { delimiter: ",", header },
    });
    expect(replies.at(-1)).toMatchObject({
      type: "imported",
      headers: header
        ? [...physicalHeaders, "Extra column 6"]
        : Array.from({ length: 6 }, (_, i) => `Column ${i + 1}`),
      rows: originals.map((cells, i) => ({
        rowId: `row:${i + 1}`,
        sourceLine: i + 1 + Number(header),
        cells,
      })),
    });
    await handle({
      ...identity,
      type: "PREVIEW_FILL",
      mapping,
      field: "quantity",
      value: "1",
    });
    expect(replies.at(-1)?.type).toBe("repair_preview");
    await handle({ ...identity, type: "COMMIT_REPAIR", previewId: "import" });
    expect(replies.at(-1)).toMatchObject({
      type: "repair_committed",
      newRevision: 1,
      result: { valid: 2, rejected: 0 },
    });
    const current = { ...identity, revision: 1 };
    await handle({ ...current, type: "PREPARE_SESSION", mapping });
    const prepared = replies.at(-1);
    if (prepared?.type !== "session_prepared")
      throw new Error(JSON.stringify(prepared));
    expect(await prepared.snapshot.original.text()).toBe(csv);
    expect(prepared.snapshot).toMatchObject({
      originalName: "headerless.csv",
      options: { delimiter: ",", header },
      cursor: 1,
      recipe: {
        source: {
          headers: header
            ? physicalHeaders
            : Array.from({ length: 6 }, (_, i) => `Column ${i + 1}`),
        },
        steps: [{ column: 5, value: "1" }],
      },
    });
    await handle({
      ...current,
      type: "EXPORT",
      mapping,
      options: { mode: "raw", allowPartial: false },
    });
    const exported = replies.at(-1);
    if (exported?.type !== "exported")
      throw new Error(JSON.stringify(exported));
    const clean = await exported.result.clean.text();
    expect(
      Papa.parse<string[]>(clean, { skipEmptyLines: true }).data.slice(1),
    ).toEqual([[...originals[0]!, "1"], originals[1]]);
    const restored: Reply[] = [];
    const reopen = createHandler((reply) => restored.push(reply));
    await reopen({
      ...identity,
      type: "RESTORE_SESSION",
      snapshot: prepared.snapshot,
      replaceCurrent: true,
    });
    expect(restored.at(-1)).toMatchObject({
      type: "session_restored",
      result: { total: 2, valid: 2, rejected: 0 },
      rows: originals.map((cells) => expect.objectContaining({ cells })),
    });
    await reopen({
      ...current,
      type: "EXPORT_DESTINATION",
      options: { mode: "raw", allowPartial: false },
    });
    const repeated = restored.at(-1);
    if (repeated?.type !== "destination_exported")
      throw new Error(JSON.stringify(repeated));
    expect(await repeated.result.clean.text()).toBe(clean);
  },
);
