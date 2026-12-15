import styles from "../../app/workbench.module.css";

type Props = {
  busy: boolean;
  allowBranch?: boolean;
  stepCount: number;
  redoCount: number;
  discardRedo: boolean;
  onConsent: (consented: boolean) => void;
  onMove: (direction: "undo" | "redo") => void;
};

export function RecipeHistory({
  busy,
  allowBranch = true,
  stepCount,
  redoCount,
  discardRedo,
  onConsent,
  onMove,
}: Props) {
  return (
    <section className={styles.panel} aria-labelledby="history-heading">
      <h2 id="history-heading" tabIndex={-1}>
        Recipe history
      </h2>
      <p>
        {stepCount} active {stepCount === 1 ? "step" : "steps"} · {redoCount}{" "}
        redo {redoCount === 1 ? "step" : "steps"}
      </p>
      <p>
        Undo or redo one ordered repair step. Counts are checked again before
        the change takes effect; original cells stay unchanged. Recipe downloads
        contain active steps only. Replacing a recipe starts a new history.
      </p>
      <div className={styles.actions}>
        <button
          disabled={busy || stepCount === 0}
          onClick={() => onMove("undo")}
        >
          Undo last step
        </button>
        <button
          disabled={busy || redoCount === 0}
          onClick={() => onMove("redo")}
        >
          Redo next step
        </button>
      </div>
      {allowBranch && redoCount > 0 && (
        <label className={styles.check}>
          <input
            type="checkbox"
            disabled={busy}
            checked={discardRedo}
            onChange={(event) => onConsent(event.target.checked)}
          />
          I confirm the next applied repair discards {redoCount} redo{" "}
          {redoCount === 1 ? "step" : "steps"}. Enable repair controls.
        </label>
      )}
    </section>
  );
}
