import { expect, test } from "@playwright/test";
import type { Reply, Request } from "../src/worker/protocol";

test("worker snapshot saves explicitly and reopens after reload with redo and exact strings", async ({
  page,
  context,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  await page.goto("/");
  const saved = await page.evaluate(async () => {
    const worker = new Worker("/src/worker/import.worker.ts", {
      type: "module",
    });
    const send = (request: Request) =>
      new Promise<Reply>((resolve, reject) => {
        worker.onerror = () => reject(new Error("Worker failed"));
        worker.onmessage = (event: MessageEvent<Reply>) => {
          if (event.data.type !== "progress") resolve(event.data);
        };
        worker.postMessage(request);
      });
    try {
      const identity = { sessionId: "original", requestId: "job", revision: 0 };
      const mapping = {
        asset_id: 0,
        label: 1,
        category: 2,
        location: 3,
        inspection_date: 4,
        quantity: 5,
      };
      await send({
        ...identity,
        type: "IMPORT",
        file: new File(
          [
            'asset_id,label,category,location,inspection_date,quantity\n0001,"two\nlines",x,x,01/02/2026,1\n0002,,x,x,2026-02-01,2',
          ],
          "private.csv",
        ),
        options: { delimiter: ",", header: true },
      });
      await send({
        ...identity,
        type: "PREVIEW_FILL",
        mapping,
        field: "label",
        value: "Fixed",
      });
      await send({ ...identity, type: "COMMIT_REPAIR", previewId: "job" });
      await send({
        ...identity,
        revision: 1,
        type: "MOVE_HISTORY",
        mapping,
        direction: "undo",
      });
      const prepared = await send({
        ...identity,
        revision: 2,
        type: "PREPARE_SESSION",
        mapping,
      });
      if (prepared.type !== "session_prepared")
        throw new Error(JSON.stringify(prepared));
      const before = (await indexedDB.databases()).map((db) => db.name);
      const path = "/src/storage/sessions.ts";
      const { saveSession } = await import(/* @vite-ignore */ path);
      await saveSession(prepared.snapshot, true);
      return {
        before,
        cursor: prepared.snapshot.cursor,
        steps: prepared.snapshot.recipe.steps.length,
        name: prepared.snapshot.originalName,
      };
    } finally {
      worker.terminate();
    }
  });
  expect(saved).toEqual({
    before: [],
    cursor: 0,
    steps: 1,
    name: "private.csv",
  });
  await page.reload();
  const loaded = await page.evaluate(async () => {
    const path = "/src/storage/sessions.ts";
    const { loadSession } = await import(/* @vite-ignore */ path);
    const saved = await loadSession();
    if (saved.state !== "ready") throw new Error(saved.state);
    const worker = new Worker("/src/worker/import.worker.ts", {
      type: "module",
    });
    const send = (request: Request) =>
      new Promise<Reply>((resolve, reject) => {
        worker.onerror = () => reject(new Error("Worker failed"));
        worker.onmessage = (event: MessageEvent<Reply>) => {
          if (event.data.type !== "progress") resolve(event.data);
        };
        worker.postMessage(request);
      });
    try {
      const identity = {
        sessionId: "reopened",
        requestId: "restore",
        revision: 0,
      };
      const restored = await send({
        ...identity,
        type: "RESTORE_SESSION",
        snapshot: saved.snapshot,
        replaceCurrent: true,
      });
      const redone = await send({
        ...identity,
        revision: 1,
        type: "MOVE_DESTINATION_HISTORY",
        direction: "redo",
      });
      const exported = await send({
        ...identity,
        revision: 2,
        type: "EXPORT_DESTINATION",
        options: { mode: "raw", allowPartial: true },
      });
      if (exported.type !== "destination_exported")
        throw new Error(JSON.stringify(exported));
      return {
        restored,
        redone,
        clean: await exported.result.clean.text(),
        total: exported.result.receipt.total,
        accepted: exported.result.receipt.accepted,
        rejected: exported.result.receipt.rejected,
      };
    } finally {
      worker.terminate();
    }
  });
  expect(loaded.restored).toMatchObject({
    type: "session_restored",
    newRevision: 1,
    snapshotName: "private.csv",
    stepCount: 0,
    redoCount: 1,
    total: 2,
    result: { rejected: 2 },
    rows: [
      { cells: ["0001", "two\nlines", "x", "x", "01/02/2026", "1"] },
      { cells: ["0002", "", "x", "x", "2026-02-01", "2"] },
    ],
  });
  expect(loaded.redone).toMatchObject({
    type: "destination_recipe_committed",
    newRevision: 2,
    stepCount: 1,
    redoCount: 0,
    result: { rejected: 1 },
  });
  expect(loaded.clean).toContain('"0002","Fixed","x","x","2026-02-01","2"');
  expect([loaded.total, loaded.accepted, loaded.rejected]).toEqual([2, 1, 1]);
  // Hold the origin lock, queue save in this tab, then clear in a second tab.
  const other = await context.newPage();
  await other.goto("/");
  const queuedSave = page.evaluate(async () => {
    const path = "/src/storage/sessions.ts";
    const { loadSession, saveSession } = await import(/* @vite-ignore */ path);
    const saved = await loadSession();
    if (saved.state !== "ready") throw new Error(saved.state);
    let held!: () => void;
    const acquired = new Promise<void>((resolve) => {
      held = resolve;
    });
    const lock = navigator.locks.request(
      "importdesk-saved-session",
      async () => {
        held();
        await new Promise<void>((resolve) =>
          document.addEventListener("release-storage-lock", () => resolve(), {
            once: true,
          }),
        );
      },
    );
    await acquired;
    const save = saveSession(saved.snapshot, true);
    document.body.dataset.saveQueued = "true";
    await save;
    await lock;
  });
  await expect
    .poll(() => page.evaluate(() => document.body.dataset.saveQueued))
    .toBe("true");
  const queuedClear = other.evaluate(async () => {
    const path = "/src/storage/sessions.ts";
    const { clearSession, loadSession } = await import(/* @vite-ignore */ path);
    await clearSession();
    return (await loadSession()).state;
  });
  await expect
    .poll(() =>
      page.evaluate(
        async () =>
          (await navigator.locks.query()).pending?.filter(
            (lock) => lock.name === "importdesk-saved-session",
          ).length,
      ),
    )
    .toBe(2);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("release-storage-lock")),
  );
  await queuedSave;
  expect(await queuedClear).toBe("missing");
  const unsupported = await other.evaluate(async () => {
    const path = "/src/storage/sessions.ts";
    const { clearSession } = await import(/* @vite-ignore */ path);
    Object.defineProperty(navigator, "locks", {
      value: undefined,
      configurable: true,
    });
    try {
      await clearSession();
      return "unexpected success";
    } catch (error) {
      return String(error);
    }
  });
  expect(unsupported).toContain("cannot coordinate saved sessions safely");
  await other.close();
  expect(payloads).toEqual([]);
});
