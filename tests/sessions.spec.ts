import { expect, test } from "@playwright/test";

test("opt-in storage survives reload, keeps failed writes and corrupt backups recoverable, then clears", async ({
  page,
}) => {
  const payloads: string[] = [];
  page.on("request", (request) => {
    if (request.postData()) payloads.push(request.url());
  });
  await page.goto("/");
  const saved = await page.evaluate(async () => {
    const storagePath = "/src/storage/sessions.ts";
    const csvPath = "/src/domain/csv.ts";
    const recipePath = "/src/domain/recipe.ts";
    const { saveSession } = await import(/* @vite-ignore */ storagePath);
    const { parseCsv } = await import(/* @vite-ignore */ csvPath);
    const { sourceDigest } = await import(/* @vite-ignore */ recipePath);
    const before = (await indexedDB.databases()).map((db) => db.name);
    const original = new Blob(["id,note\n0001,01/02/2026\n0002,"]);
    const options = { delimiter: ",", header: true };
    const source = await parseCsv(original, options);
    const snapshot = {
      version: 1,
      originalName: "private.csv",
      original,
      options,
      cursor: 0,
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
          {
            operation: "set-cell",
            column: 1,
            rowId: "row:2",
            value: "repaired",
          },
        ],
      },
    };
    let consentError = "";
    try {
      await saveSession(snapshot, false);
    } catch (e) {
      consentError = String(e);
    }
    const afterDenied = (await indexedDB.databases()).map((db) => db.name);
    await saveSession(snapshot, true);
    return { before, afterDenied, consentError };
  });
  expect(saved.before).not.toContain("importdesk-sessions");
  expect(saved.afterDenied).not.toContain("importdesk-sessions");
  expect(saved.consentError).toContain("explicit");
  await page.reload();
  const recovered = await page.evaluate(async () => {
    const path = "/src/storage/sessions.ts";
    const { loadSession, saveSession } = await import(/* @vite-ignore */ path);
    const loaded = await loadSession();
    if (loaded.state !== "ready") throw new Error("Restore failed");
    const originalText = await loaded.snapshot.original.text();
    const put = IDBObjectStore.prototype.put;
    let quotaError = "";
    try {
      IDBObjectStore.prototype.put = function () {
        throw new DOMException("Injected full disk", "QuotaExceededError");
      };
      await saveSession({ ...loaded.snapshot, cursor: 1 }, true);
    } catch (e) {
      quotaError = String(e);
    } finally {
      IDBObjectStore.prototype.put = put;
    }
    const afterQuota = await loadSession();
    const open = indexedDB.open.bind(indexedDB);
    let unavailableError = "";
    try {
      indexedDB.open = () => {
        throw new DOMException("Injected denial", "SecurityError");
      };
      await saveSession(loaded.snapshot, true);
    } catch (e) {
      unavailableError = String(e);
    } finally {
      indexedDB.open = open;
    }
    const originalBytes = new Uint8Array(
      await loaded.snapshot.original.arrayBuffer(),
    );
    // Simulate disk corruption. Loading must retain this exact raw data.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("importdesk-sessions");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("sessions", "readwrite");
        tx.objectStore("sessions").put({
          id: "current",
          snapshot: {
            ...loaded.snapshot,
            original: originalBytes,
            originalType: "text/csv",
            version: 99,
          },
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
    const corrupt = await loadSession();
    const repeated = await loadSession();
    return {
      originalText,
      cursor: loaded.snapshot.cursor,
      steps: loaded.snapshot.recipe.steps,
      quotaError,
      unavailableError,
      afterQuota:
        afterQuota.state === "ready" ? afterQuota.snapshot.cursor : -1,
      corruptState: corrupt.state,
      repeatedState: repeated.state,
      rawText:
        corrupt.state === "corrupt"
          ? new TextDecoder().decode(corrupt.raw.original)
          : "",
      rawVersion: corrupt.state === "corrupt" ? corrupt.raw.version : null,
    };
  });
  expect(recovered.originalText).toBe("id,note\n0001,01/02/2026\n0002,");
  expect(recovered.cursor).toBe(0);
  expect(recovered.steps).toHaveLength(1);
  expect(recovered.quotaError).toContain("unsaved");
  expect(recovered.afterQuota).toBe(0);
  expect(recovered.unavailableError).toContain("SecurityError");
  expect(recovered.corruptState).toBe("corrupt");
  expect(recovered.repeatedState).toBe("corrupt");
  expect(recovered.rawVersion).toBe(99);
  expect(recovered.rawText).toBe(recovered.originalText);
  const cleared = await page.evaluate(async () => {
    const path = "/src/storage/sessions.ts";
    const { clearSession, loadSession } = await import(/* @vite-ignore */ path);
    await clearSession();
    return (await loadSession()).state;
  });
  expect(cleared).toBe("missing");
  expect(payloads).toEqual([]);
});
