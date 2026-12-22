import Dexie from "dexie";
import { z } from "zod";
import { LIMITS } from "../domain/csv";
import {
  validateSnapshot,
  snapshotSchema,
  type SessionSnapshot,
} from "./session-snapshot";

// Byte arrays avoid WebKit's Blob/File IndexedDB serialization failure.
const storedSnapshotSchema = snapshotSchema.extend({
  original: z
    .instanceof(Uint8Array)
    .refine((bytes) => bytes.byteLength <= LIMITS.bytes),
  originalType: z.string().max(255),
});
const DATABASE = "importdesk-sessions";
// V1 stores one explicitly saved workbench. No database opens at module import.
function database() {
  const db = new Dexie(DATABASE);
  db.version(1).stores({ sessions: "id" });
  db.on("versionchange", () => db.close());
  return db;
}
// Serialize validation and transactions across tabs, including save followed by clear.
function withSessionLock<T>(operation: () => Promise<T>): Promise<T> {
  if (typeof navigator === "undefined" || !navigator.locks)
    return Promise.reject(
      new Error(
        "This browser cannot coordinate saved sessions safely. Keep this workbench open and export your files.",
      ),
    );
  return navigator.locks.request("importdesk-saved-session", operation);
}

type Stored = { id: "current"; snapshot: unknown };
export type SavedSession =
  | { state: "missing" }
  | { state: "ready"; snapshot: SessionSnapshot }
  | { state: "corrupt"; raw: unknown; message: string };

// The caller owns the in-memory workbench; a failed write never replaces it.
export async function saveSession(
  input: unknown,
  consent: boolean,
): Promise<void> {
  if (!consent)
    throw new Error("Saving requires explicit local-storage consent.");
  return withSessionLock(async () => {
    const snapshot = await validateSnapshot(input);
    if (!snapshot) throw new Error("Session save cancelled.");
    const stored = {
      ...snapshot,
      original: new Uint8Array(await snapshot.original.arrayBuffer()),
      originalType: snapshot.original.type,
    };
    const db = database();
    try {
      await db.transaction("rw", db.table("sessions"), async () => {
        await db
          .table<Stored>("sessions")
          .put({ id: "current", snapshot: stored });
      });
    } catch (error) {
      if (error instanceof Error && error.name === "QuotaExceededError")
        throw new Error(
          "Device storage is full. This session is unsaved; keep it open and export a backup.",
        );
      throw error;
    } finally {
      db.close();
    }
  });
}

// Reading never deletes or repairs corrupt/unsupported data; retain it for backup.
export async function loadSession(): Promise<SavedSession> {
  return withSessionLock(async (): Promise<SavedSession> => {
    const db = database();
    let record: Stored | undefined;
    try {
      record = await db.table<Stored>("sessions").get("current");
    } finally {
      db.close();
    }
    if (!record) return { state: "missing" };
    try {
      const stored = storedSnapshotSchema.parse(record.snapshot);
      const { original, originalType, ...metadata } = stored;
      const snapshot = await validateSnapshot({
        ...metadata,
        original: new Blob([new Uint8Array(original)], { type: originalType }),
      });
      if (!snapshot) throw new Error("Session restore cancelled.");
      return { state: "ready", snapshot };
    } catch (error) {
      return {
        state: "corrupt",
        raw: record.snapshot,
        message:
          error instanceof Error
            ? error.message
            : "Saved session is unreadable.",
      };
    }
  });
}

// Clear is a separate explicit action, never an error-recovery side effect.
export async function clearSession(): Promise<void> {
  return withSessionLock(async () => {
    const db = database();
    try {
      await db.table("sessions").delete("current");
    } finally {
      db.close();
    }
  });
}
