import { useEffect, useRef, useState } from "react";
import type { SessionSnapshot } from "../../storage/session-snapshot";
import {
  clearSession,
  loadSession,
  saveSession,
  type SavedSession,
} from "../../storage/sessions";
import { LIMITS } from "../../domain/csv";
import styles from "../../app/workbench.module.css";

type Props = {
  busy: boolean;
  canPrepare: boolean;
  snapshot: SessionSnapshot | null;
  onBusy: (busy: boolean) => void;
  onPrepare: () => void;
  onRestore: (snapshot: SessionSnapshot) => void;
};

export function SavedSessionPanel({
  busy,
  canPrepare,
  snapshot,
  onBusy,
  onPrepare,
  onRestore,
}: Props) {
  const [consent, setConsent] = useState(false);
  const [replace, setReplace] = useState(false);
  const [clear, setClear] = useState(false);
  const [saved, setSaved] = useState<SavedSession | null>(null);
  const [message, setMessage] = useState(
    "Nothing is saved automatically. Changes after a save require another save.",
  );
  const [error, setError] = useState("");
  const [usage, setUsage] = useState("");
  const errorFocus = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorFocus.current?.focus();
  }, [error]);

  async function operate(action: () => Promise<void>) {
    if (busy) return;
    onBusy(true);
    setError("");
    try {
      await action();
      // Origin-wide estimates include other browser data and are not a reservation.
      try {
        const estimate = await navigator.storage?.estimate();
        setUsage(
          estimate?.usage !== undefined
            ? `Origin storage estimate: ${Math.ceil(estimate.usage / 1024)} KiB used${estimate.quota ? ` of ${Math.floor(estimate.quota / 1024)} KiB available` : ""}.`
            : "Storage estimates are unavailable.",
        );
      } catch {
        setUsage("Storage estimates are unavailable.");
      }
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Saved-session operation failed. Keep the current workbench open and download backups.",
      );
    } finally {
      onBusy(false);
    }
  }

  return (
    <section
      className={`${styles.panel} ${styles.exportReview}`}
      aria-labelledby="saved-session-heading"
    >
      <h2 id="saved-session-heading" tabIndex={-1}>
        Save on this device
      </h2>
      <p>
        Optional: keep one original CSV, destination, mapping and complete
        repair history in this browser’s IndexedDB. Saving replaces the previous
        saved copy. Browser storage can be cleared or evicted; download your
        original and recipe too. No file is uploaded.
      </p>
      <fieldset disabled={busy}>
        <legend>Explicit local saving</legend>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(e) => setConsent(e.target.checked)}
          />
          I allow saving the original file and repair history on this device
        </label>
        <div className={styles.actions}>
          <button disabled={!consent || !canPrepare} onClick={onPrepare}>
            Prepare session save
          </button>
          <button
            disabled={!consent || !snapshot}
            onClick={() => {
              if (snapshot)
                void operate(async () => {
                  await saveSession(snapshot, consent);
                  setSaved(null);
                  setMessage(
                    "Save completed. Later changes require another save. The current workbench is unchanged.",
                  );
                });
            }}
          >
            Save prepared session
          </button>
        </div>
        {!canPrepare && (
          <p>
            Import and confirm a destination mapping before preparing a save.
          </p>
        )}
        {snapshot && <SnapshotBackup snapshot={snapshot} />}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Inspect and reopen a saved copy</legend>
        <button
          onClick={() =>
            void operate(async () => {
              setSaved(null);
              setReplace(false);
              const result = await loadSession();
              setSaved(result);
              setMessage(
                result.state === "missing"
                  ? "No saved session was found."
                  : result.state === "corrupt"
                    ? "Saved data is unreadable or unsupported. It has been retained; the current workbench is unchanged."
                    : "Saved copy validated. Review it before replacing the current workbench.",
              );
            })
          }
        >
          Inspect saved session
        </button>
        {saved?.state === "ready" && (
          <>
            <p>
              <bdi>{saved.snapshot.originalName}</bdi> ·{" "}
              {saved.snapshot.recipe.destination.label} ·{" "}
              {saved.snapshot.cursor} active steps ·{" "}
              {saved.snapshot.recipe.steps.length - saved.snapshot.cursor} redo
              steps.
            </p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={replace}
                onChange={(e) => setReplace(e.target.checked)}
              />
              I confirm replacing the open workbench and all undo/redo history
            </label>
            <button
              disabled={!replace}
              onClick={() => {
                onRestore(saved.snapshot);
                setSaved(null);
                setReplace(false);
              }}
            >
              Reopen saved session
            </button>
          </>
        )}
        {saved?.state === "corrupt" && (
          <p className={styles.error}>
            Saved copy could not be validated. Keep the original CSV and recipe
            backups. Clearing is a separate action below.
          </p>
        )}
      </fieldset>
      {saved?.state === "corrupt" && (
        <CorruptBackup raw={saved.raw} disabled={busy} />
      )}
      <fieldset disabled={busy}>
        <legend>Remove the saved copy</legend>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={clear}
            onChange={(e) => setClear(e.target.checked)}
          />
          I confirm deleting the saved copy from this browser
        </label>
        <button
          disabled={!clear}
          onClick={() =>
            void operate(async () => {
              await clearSession();
              setSaved(null);
              setClear(false);
              setMessage(
                "Saved copy deleted. The open workbench and downloaded backups are unchanged.",
              );
            })
          }
        >
          Delete saved session
        </button>
      </fieldset>
      <p aria-live="polite">{message}</p>
      {usage && (
        <p>
          {usage} This covers the whole origin and does not guarantee future
          space.
        </p>
      )}
      {error && (
        <p role="alert" tabIndex={-1} ref={errorFocus} className={styles.error}>
          {error}
        </p>
      )}
    </section>
  );
}

function SnapshotBackup({ snapshot }: { snapshot: SessionSnapshot }) {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const urls = [
      snapshot.original,
      new Blob([JSON.stringify(snapshot.recipe, null, 2)], {
        type: "application/json",
      }),
    ].map((blob) => URL.createObjectURL(blob));
    setUrls(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [snapshot]);
  return (
    <>
      <p>
        Prepared: <bdi>{snapshot.originalName}</bdi> · {snapshot.cursor} active
        / {snapshot.recipe.steps.length} total steps. The recipe backup includes
        redo steps; replaying it applies all steps. Undo{" "}
        {snapshot.recipe.steps.length - snapshot.cursor} steps to recover this
        cursor. Import settings:{" "}
        {snapshot.options.delimiter === "\t"
          ? "tab"
          : snapshot.options.delimiter === ";"
            ? "semicolon"
            : "comma"}
        , {snapshot.options.header ? "with headers" : "without headers"}.
      </p>
      <div className={styles.actions}>
        <a href={urls[0]} download="original-source.csv">
          Download original backup
        </a>
        <a href={urls[1]} download="saved-session-recipe-v2.json">
          Download full history recipe
        </a>
      </div>
    </>
  );
}

// Recover available original bytes without interpreting or repairing unsupported metadata.
function CorruptBackup({ raw, disabled }: { raw: unknown; disabled: boolean }) {
  const [backup, setBackup] = useState<{
    original: Blob | null;
    metadata: Blob;
  } | null>(null);
  const [error, setError] = useState("");
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    if (!backup) return;
    const urls = [
      backup.metadata,
      ...(backup.original ? [backup.original] : []),
    ].map((blob) => URL.createObjectURL(blob));
    setUrls(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [backup]);
  return (
    <div>
      <button
        disabled={disabled}
        onClick={() => {
          try {
            const bytes =
              raw && typeof raw === "object" && "original" in raw
                ? raw.original
                : null;
            const original =
              bytes instanceof Uint8Array && bytes.byteLength <= LIMITS.bytes
                ? new Blob([new Uint8Array(bytes)])
                : bytes instanceof Blob && bytes.size <= LIMITS.bytes
                  ? bytes
                  : null;
            const metadata = JSON.stringify(
              raw,
              (key, value: unknown) =>
                key === "original"
                  ? "Original bytes supplied separately when recoverable"
                  : value,
              2,
            );
            if (!metadata)
              throw new Error("Saved metadata cannot be serialized.");
            setBackup({
              original,
              metadata: new Blob([metadata], { type: "application/json" }),
            });
          } catch {
            setError(
              "Recovery backup could not be prepared. Saved data has not been deleted.",
            );
          }
        }}
      >
        Prepare unreadable copy backup
      </button>
      {backup && (
        <>
          <p>
            Unvalidated recovery data: these files are for diagnosis, not recipe
            replay. The saved record is retained.{" "}
            {backup.original
              ? "Available original bytes are supplied separately."
              : "Original bytes could not be recovered."}
          </p>
          <div className={styles.actions}>
            <a href={urls[0]} download="unvalidated-session-metadata.json">
              Download unvalidated metadata
            </a>
            {backup.original && (
              <a href={urls[1]} download="unvalidated-original.bin">
                Download recovered original bytes
              </a>
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
