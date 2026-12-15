import { useEffect, useRef, useState } from "react";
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
  const previewFocus = useRef<HTMLHeadingElement>(null);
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
  useEffect(() => {
    if (preview) previewFocus.current?.focus();
  }, [preview]);
  const previewMapping: Record<string, number | null> = preview?.mapping ?? {};
  const matches =
    preview && fields.every(({ id }) => mapping[id] === previewMapping[id]);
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
            const text = await selected.text();
            if (generation.current === current) onPreview(text);
          } catch {
            if (generation.current === current)
              setError("Recipe could not be read. Select the file again.");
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
        <section aria-labelledby={`${idPrefix}-preview-heading`}>
          <h3
            id={`${idPrefix}-preview-heading`}
            tabIndex={-1}
            ref={previewFocus}
          >
            Inspect recipe replacement
          </h3>
          <p>
            {stepCount} current steps → {preview.stepCount} proposed steps.{" "}
            {preview.result.total} source rows = {preview.result.valid} accepted
            + {preview.result.rejected} rejected, including{" "}
            {preview.result.excluded} explicitly excluded rows. Showing the
            first {preview.examples.length} original rows.
          </p>
          <ul>
            {fields.map(({ id, label }) => (
              <li key={id}>
                {label} ←{" "}
                <bdi>
                  {previewMapping[id] == null
                    ? "Unmapped optional field"
                    : headers[previewMapping[id]!]}
                </bdi>{" "}
                (column{" "}
                {previewMapping[id] == null ? "none" : previewMapping[id]! + 1})
              </li>
            ))}
          </ul>
          {!matches && (
            <p className={styles.error}>
              Recipe mapping differs. Confirm these columns in inventory mapping
              above, then preview again before applying.
            </p>
          )}
          <div
            className={styles.tableScroll}
            role="region"
            aria-label="Recipe before and after"
            tabIndex={0}
          >
            <table>
              <caption>Original / proposed rows · exact cells as JSON</caption>
              <thead>
                <tr>
                  <th scope="col">Source line</th>
                  <th scope="col">Original</th>
                  <th scope="col">Proposed</th>
                  <th scope="col">Disposition</th>
                </tr>
              </thead>
              <tbody>
                {preview.examples.map(({ original, repaired, excluded }) => (
                  <tr key={original.rowId}>
                    <th scope="row">{original.sourceLine}</th>
                    <td>
                      <bdi>{JSON.stringify(original.cells)}</bdi>
                    </td>
                    <td>
                      <bdi>{JSON.stringify(repaired.cells)}</bdi>
                    </td>
                    <td>
                      {excluded
                        ? "Excluded; preserved in rejected report"
                        : "Included in validation"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {"canCommit" in preview && !preview.canCommit && (
            <p>
              This recipe already matches the current repairs. Nothing to
              replace.
            </p>
          )}
          {discardBlocked && (
            <p>
              Confirm discarding redo steps in Recipe history before replacing
              this recipe.
            </p>
          )}
          <button
            className={styles.primary}
            disabled={
              busy ||
              discardBlocked ||
              !confirmed ||
              !matches ||
              ("canCommit" in preview && !preview.canCommit)
            }
            onClick={onApply}
          >
            Replace with {preview.stepCount} recipe steps
          </button>
        </section>
      )}
    </section>
  );
}
