import { useEffect, useRef, useState } from "react";
import { readUtf8 } from "../../domain/utf8";
import { RecipePreview } from "./RecipePreview";
import { INVENTORY_FIELDS } from "../../domain/inventory";
import type { Reply } from "../../worker/protocol";
import styles from "../../app/workbench.module.css";

type Props = {
  busy: boolean;
  discardBlocked: boolean;
  headers: string[];
  mapping: Record<string, number | null>;
  fields?: readonly { id: string; label: string }[];
  custom?: boolean;
  downloadBlocked?: boolean;
  idPrefix?: string;
  stepCount: number;
  file: Blob | null;
  preview: Extract<
    Reply,
    { type: "recipe_preview" | "destination_recipe_preview" }
  > | null;
  onChange: () => void;
  onDownload: () => void;
  onPreview: (text: string) => void;
  onApply: () => void;
};

export function RecipeReview({
  busy,
  fields = INVENTORY_FIELDS,
  custom = false,
  downloadBlocked = false,
  idPrefix = "recipe",
  discardBlocked,
  headers,
  mapping,
  stepCount,
  file,
  preview,
  onChange,
  onDownload,
  onPreview,
  onApply,
}: Props) {
  const [url, setUrl] = useState("");
  const [selected, setSelected] = useState<File | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const generation = useRef(0);
  const errorFocus = useRef<HTMLParagraphElement>(null);
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  useEffect(() => {
    if (error) errorFocus.current?.focus();
  }, [error]);
  return (
    <section
      className={`${styles.panel} ${styles.exportReview}`}
      aria-labelledby={`${idPrefix}-heading`}
    >
      <h2 id={`${idPrefix}-heading`} tabIndex={-1}>
        {custom
          ? "Replay a custom destination recipe"
          : "7. Save or replay a recipe"}
      </h2>
      {custom && (
        <p>
          Custom destination recipe v2: review the embedded rules and source
          columns below before replacing the active session. This also replaces
          inventory repairs.
        </p>
      )}
      <p>
        Save the confirmed mapping and {stepCount} ordered repair steps as
        versioned JSON. Recipes contain replacement values and source headers;
        store them as carefully as your CSV. No original row payload is
        included.
      </p>
      <button
        disabled={busy || reading || downloadBlocked}
        onClick={onDownload}
      >
        {custom ? "Prepare custom recipe download" : "Prepare recipe download"}
      </button>
      {url && (
        <p>
          <a
            href={url}
            download={
              custom ? "destination-recipe-v2.json" : "inventory-recipe-v1.json"
            }
          >
            {custom ? "Download custom recipe JSON" : "Download recipe JSON"}
          </a>
        </p>
      )}
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          if (!selected || !confirmed || busy || reading) return;
          setError("");
          // Match the worker's byte bound before allocating file text on the main thread.
          if (selected.size > 4 * 1024 * 1024) {
            setError(
              "Recipe exceeds 4 MiB. Choose a smaller recipe JSON file.",
            );
            return;
          }
          const current = ++generation.current;
          setReading(true);
          try {
            const text = await readUtf8(selected);
            if (generation.current === current) onPreview(text);
          } catch (cause) {
            if (generation.current === current)
              setError(
                cause instanceof Error
                  ? cause.message
                  : "Recipe could not be read. Select the file again.",
              );
          } finally {
            if (generation.current === current) setReading(false);
          }
        }}
      >
        <fieldset disabled={busy || reading}>
          <legend>Replace the entire current recipe</legend>
          <label>
            {custom
              ? "Choose custom destination recipe JSON"
              : "Choose recipe JSON"}
            <input
              type="file"
              accept=".json,application/json"
              onChange={(event) => {
                generation.current++;
                setSelected(event.target.files?.[0] ?? null);
                setConfirmed(false);
                setError("");
                onChange();
              }}
            />
          </label>
          <p>
            Preview starts from original values and replaces all current steps,
            including duplicate selections. An empty recipe resets repairs. Fill
            and date steps can replay on matching headers; duplicate selections
            and manual cell edits require the identical original file.
          </p>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(event) => {
                setConfirmed(event.target.checked);
                onChange();
              }}
            />
            {custom
              ? "I confirm replacing the active destination, rules and all repair history"
              : "I understand this replaces all current repair steps"}
          </label>
          <button type="submit" disabled={!selected || !confirmed}>
            {custom
              ? "Preview custom recipe replacement"
              : "Preview recipe replacement"}
          </button>
        </fieldset>
      </form>
      {reading && <p role="status">Reading recipe locally…</p>}
      {error && (
        <p role="alert" tabIndex={-1} ref={errorFocus} className={styles.error}>
          {error}
        </p>
      )}
      {preview && (
        <RecipePreview
          preview={preview}
          fields={fields}
          mapping={mapping}
          headers={headers}
          stepCount={stepCount}
          idPrefix={idPrefix}
          busy={busy}
          blocked={discardBlocked || !confirmed}
          onApply={onApply}
        />
      )}
    </section>
  );
}
