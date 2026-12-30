import { useLayoutEffect, useRef } from "react";
import type { Reply } from "../../worker/protocol";
import styles from "../../app/workbench.module.css";

type Props = {
  preview: Extract<
    Reply,
    { type: "recipe_preview" | "destination_recipe_preview" }
  >;
  fields: readonly { id: string; label: string }[];
  mapping: Record<string, number | null>;
  headers: string[];
  stepCount: number;
  idPrefix: string;
  busy: boolean;
  blocked: boolean;
  append?: boolean;
  onApply: () => void;
};

export function RecipePreview({
  preview,
  fields,
  mapping,
  headers,
  stepCount,
  idPrefix,
  busy,
  blocked,
  append = false,
  onApply,
}: Props) {
  const previewFocus = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    previewFocus.current?.focus();
  }, [preview]);
  const previewMapping: Record<string, number | null> = preview.mapping;
  const matches = fields.every(({ id }) => mapping[id] === previewMapping[id]);
  return (
    <section aria-labelledby={`${idPrefix}-preview-heading`}>
      <h3 id={`${idPrefix}-preview-heading`} tabIndex={-1} ref={previewFocus}>
        {append ? "Inspect proposed repair" : "Inspect recipe replacement"}
      </h3>
      <p>
        {stepCount} current steps → {preview.stepCount} proposed steps.{" "}
        {preview.result.total} source rows = {preview.result.valid} accepted +{" "}
        {preview.result.rejected} rejected, including {preview.result.excluded}{" "}
        explicitly excluded rows. Showing the first {preview.examples.length}{" "}
        original rows.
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
          This recipe already matches the current repairs. Nothing to replace.
        </p>
      )}
      {blocked && !append && (
        <p>
          Confirm replacement and any redo discard before applying this recipe.
        </p>
      )}
      <button
        className={styles.primary}
        disabled={
          busy ||
          blocked ||
          !matches ||
          ("canCommit" in preview && !preview.canCommit)
        }
        onClick={onApply}
      >
        {append
          ? "Apply proposed repair"
          : `Replace with ${preview.stepCount} recipe steps`}
      </button>
    </section>
  );
}
