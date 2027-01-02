import { expect, test } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

// Exercise the supported history bound independently of the large-row benchmark.
test("100-step saved history retains its cursor, rejects corrupt redo and round-trips exact exports", async ({
  page,
}) => {
  const payloads: string[] = [];
  page.on("request", (request) => {
    if (request.postData() || !["GET", "HEAD"].includes(request.method()))
      payloads.push(request.url());
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const snapshotPath = "/src/storage/session-snapshot.ts";
    const recipePath = "/src/domain/recipe.ts";
    const csvPath = "/src/domain/csv.ts";
    const storagePath = "/src/storage/sessions.ts";
    const {
      validateSnapshot,
    }: typeof import("../src/storage/session-snapshot") = await import(
      /* @vite-ignore */ snapshotPath
    );
    const { sourceDigest }: typeof import("../src/domain/recipe") =
      await import(/* @vite-ignore */ recipePath);
    const { parseCsv }: typeof import("../src/domain/csv") = await import(
      /* @vite-ignore */ csvPath
    );
    const {
      saveSession,
      loadSession,
    }: typeof import("../src/storage/sessions") = await import(
      /* @vite-ignore */ storagePath
    );
    const original = new Blob(['id,note\r\n0001,"two\nlines"\r\n0002,']);
    const options = { delimiter: "," as const, header: true };
    const source = await parseCsv(original, options);
    const steps = Array.from({ length: 100 }, (_, index) => ({
      operation: "set-cell" as const,
      column: 1,
      rowId: "row:2",
      value: `${index}: é, "quoted"\n=literal`,
    }));
    const snapshot = await validateSnapshot({
      version: 1,
      originalName: "history.csv",
      original,
      options,
      recipe: {
        version: 2,
        destination: {
          version: 1,
          id: "notes",
          label: "Notes",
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
              required: true,
              unique: false,
            },
          ],
        },
        source: { headers: source.headers, digest: await sourceDigest(source) },
        mapping: { id: 0, note: 1 },
        steps,
      },
      cursor: 99,
    });
    if (!snapshot) throw new Error("Unexpected cancellation");
    await saveSession(snapshot, true);
    // Neither an oversized history nor an invalid final redo may replace the good copy.
    for (const invalid of [
      {
        ...snapshot,
        recipe: { ...snapshot.recipe, steps: [...steps, steps[0]] },
      },
      {
        ...snapshot,
        recipe: {
          ...snapshot.recipe,
          steps: [...steps.slice(0, 99), { ...steps[99], rowId: "row:999" }],
        },
      },
    ]) {
      let rejected = false;
      try {
        await saveSession(invalid, true);
      } catch {
        rejected = true;
      }
      if (!rejected) throw new Error("Invalid history was saved");
      const retained = await loadSession();
      if (
        retained.state !== "ready" ||
        retained.snapshot.cursor !== 99 ||
        retained.snapshot.recipe.steps.length !== 100
      )
        throw new Error("Failed save destroyed previous history");
    }
  });
  await page.reload();
  const result = await page.evaluate(async () => {
    const storagePath = "/src/storage/sessions.ts";
    const csvPath = "/src/domain/csv.ts";
    const { loadSession }: typeof import("../src/storage/sessions") =
      await import(/* @vite-ignore */ storagePath);
    const { parseCsv }: typeof import("../src/domain/csv") = await import(
      /* @vite-ignore */ csvPath
    );
    const saved = await loadSession();
    if (saved.state !== "ready") throw new Error(saved.state);
    const worker = new Worker("/src/worker/import.worker.ts", {
      type: "module",
    });
    const identity = {
      sessionId: "max-history",
      requestId: "restore",
      revision: 0,
    };
    const send = (request: Request) =>
      new Promise<Reply>((resolve, reject) => {
        worker.onerror = () => reject(new Error("Worker failed"));
        worker.onmessage = (event: MessageEvent<Reply>) => {
          if (event.data.type !== "progress") resolve(event.data);
        };
        worker.postMessage(request);
      });
    try {
      const restored = await send({
        ...identity,
        type: "RESTORE_SESSION",
        snapshot: saved.snapshot,
        replaceCurrent: true,
      });
      const exports = [];
      for (let revision = 1; revision <= 3; revision++) {
        const exported = await send({
          ...identity,
          revision,
          type: "EXPORT_DESTINATION",
          options: { mode: "raw", allowPartial: false },
        });
        if (exported.type !== "destination_exported")
          throw new Error(JSON.stringify(exported));
        const parsed = await parseCsv(exported.result.clean, {
          delimiter: ",",
          header: true,
        });
        exports.push({
          cells: parsed.rows.map((row: { cells: string[] }) => row.cells),
          total: exported.result.receipt.total,
          accepted: exported.result.receipt.accepted,
          rejected: exported.result.receipt.rejected,
        });
        if (revision < 3) {
          const moved = await send({
            ...identity,
            revision,
            type: "MOVE_DESTINATION_HISTORY",
            direction: revision === 1 ? "redo" : "undo",
          });
          if (moved.type !== "destination_recipe_committed")
            throw new Error(JSON.stringify(moved));
        }
      }
      const prepared = await send({
        ...identity,
        revision: 3,
        type: "PREPARE_SESSION",
        mapping: {
          asset_id: null,
          label: null,
          category: null,
          location: null,
          inspection_date: null,
          quantity: null,
        },
      });
      const authored = await send({
        ...identity,
        revision: 3,
        type: "PREVIEW_DESTINATION_STEP",
        step: {
          operation: "set-cell",
          column: 1,
          rowId: "row:2",
          value: "Authored",
        },
        discardRedo: true,
      });
      const committed = await send({
        ...identity,
        revision: 3,
        type: "COMMIT_DESTINATION_RECIPE",
        previewId: identity.requestId,
        replaceCurrent: true,
      });
      const blocked = await send({
        ...identity,
        revision: 4,
        type: "PREVIEW_DESTINATION_STEP",
        step: { operation: "trim", column: 1 },
        discardRedo: false,
      });
      return {
        restored,
        exports,
        authored,
        committed,
        blocked,
        prepared:
          prepared.type === "session_prepared"
            ? {
                cursor: prepared.snapshot.cursor,
                count: prepared.snapshot.recipe.steps.length,
                original: await prepared.snapshot.original.text(),
                steps: prepared.snapshot.recipe.steps,
              }
            : prepared,
      };
    } finally {
      worker.terminate();
    }
  });
  expect(result.restored).toMatchObject({
    type: "session_restored",
    newRevision: 1,
    stepCount: 99,
    redoCount: 1,
    total: 2,
    result: { rejected: 0 },
    rows: [
      { rowId: "row:1", cells: ["0001", "two\nlines"] },
      { rowId: "row:2", cells: ["0002", ""] },
    ],
  });
  for (const [index, exported] of result.exports.entries()) {
    expect(exported).toEqual({
      cells: [
        ["0001", "two\nlines"],
        ["0002", `${index === 1 ? 99 : 98}: é, "quoted"\n=literal`],
      ],
      total: 2,
      accepted: 2,
      rejected: 0,
    });
  }
  expect(result.prepared).toMatchObject({
    cursor: 99,
    count: 100,
    original: 'id,note\r\n0001,"two\nlines"\r\n0002,',
  });
  expect(result.authored).toMatchObject({
    type: "destination_recipe_preview",
    stepCount: 100,
    examples: [{}, { repaired: { cells: ["0002", "Authored"] } }],
  });
  expect(result.committed).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 4,
    stepCount: 100,
    redoCount: 0,
  });
  expect(result.blocked.type).toBe("error");
  expect(payloads).toEqual([]);
});
