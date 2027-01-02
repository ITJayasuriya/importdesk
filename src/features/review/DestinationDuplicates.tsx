import { useState } from "react";
import type { DestinationSchema } from "../../domain/destination-schema";
import type { DuplicatePage, DuplicatePreview } from "../../domain/duplicates";
import { DuplicateReview } from "./DuplicateReview";
import styles from "../../app/workbench.module.css";

type Props = {
  fields: DestinationSchema["fields"];
  mapping: Record<string, number | null>;
  headers: string[];
  busy: boolean;
  stepCount: number;
  redoCount: number;
  result: DuplicatePage | null;
  preview: DuplicatePreview | null;
  onChange: () => void;
  onPage: (column: number, page: number) => void;
  onPreview: (column: number, rowId: string, discardRedo: boolean) => void;
  onApply: () => void;
};
export function DestinationDuplicates(props: Props) {
  const [fieldId, setFieldId] = useState("");
  const [discardRedo, setDiscardRedo] = useState(false);
  const column = props.mapping[fieldId];
  return (
    <DuplicateReview
      idPrefix="custom-duplicates"
      headers={props.headers}
      busy={props.busy || column == null}
      stepCount={props.stepCount}
      selectionBlocked={props.redoCount > 0 && !discardRedo}
      result={props.result}
      preview={props.preview}
      onPage={(page) => {
        if (column != null) props.onPage(column, page);
      }}
      onPreview={(rowId) => {
        if (column != null) props.onPreview(column, rowId, discardRedo);
      }}
      onApply={props.onApply}
      controls={
        <fieldset className={styles.repairControls} disabled={props.busy}>
          <legend>Duplicate comparison scope</legend>
          <label>
            Unique destination field
            <select
              value={fieldId}
              onChange={(event) => {
                setFieldId(event.target.value);
                setDiscardRedo(false);
                props.onChange();
              }}
            >
              <option value="">Choose a mapped unique field</option>
              {props.fields
                .filter(({ id, unique }) => unique && props.mapping[id] != null)
                .map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
            </select>
          </label>
          {props.redoCount > 0 && (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={discardRedo}
                onChange={(event) => {
                  setDiscardRedo(event.target.checked);
                  props.onChange();
                }}
              />
              I confirm discarding {props.redoCount} redo steps if this
              duplicate choice is applied
            </label>
          )}
          {props.stepCount >= 100 && (
            <p>
              100 active steps reached. Undo before adding a duplicate choice.
            </p>
          )}
        </fieldset>
      }
    />
  );
}
