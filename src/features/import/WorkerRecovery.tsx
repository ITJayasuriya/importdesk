import { useState } from "react";
import styles from "../../app/workbench.module.css";

export function WorkerRecovery({
  failed,
  storing,
  onRestart,
}: {
  failed: boolean;
  storing: boolean;
  onRestart: () => void;
}) {
  const [consent, setConsent] = useState(false);
  return (
    <section
      className={`${styles.panel} ${styles.exportReview}`}
      aria-labelledby="worker-recovery-heading"
    >
      <h2 id="worker-recovery-heading" tabIndex={-1}>
        Restart local processing
      </h2>
      <p>
        {failed
          ? "The processing worker is unavailable."
          : "If processing is stuck, try Cancel processing first. Restart only if you need to abandon the open workbench."}
      </p>
      <p>
        Restart terminates the worker and clears the open source, previews,
        downloads and all unsaved undo/redo history. It does not save, change or
        delete the saved copy on this device or files you already downloaded.
      </p>
      <p>
        After restarting, inspect and reopen a saved copy below. Otherwise
        select the original CSV again and replay a recipe you already
        downloaded. Changes since your last save or recipe backup cannot be
        recovered.
      </p>
      <p>
        Restart may need to load the app’s worker script. If it fails while
        offline, reconnect and retry; your CSV stays local.
      </p>
      <fieldset disabled={storing}>
        <legend>Confirm clearing the open workbench</legend>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          I understand restarting clears the open workbench and unsaved repairs
        </label>
        <button disabled={!consent} onClick={onRestart}>
          Restart processing
        </button>
      </fieldset>
      {storing && (
        <p>Wait for the saved-session operation to finish before restarting.</p>
      )}
    </section>
  );
}
