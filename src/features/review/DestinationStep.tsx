import { useState } from "react";
import type { DestinationSchema } from "../../domain/destination-schema";
import type { DateFormat, RepairStep } from "../../domain/repair";
import styles from "../../app/workbench.module.css";

type Props = {
  fields: DestinationSchema["fields"];
  mapping: Record<string, number | null>;
  totalRows: number;
  busy: boolean;
  redoCount: number;
  stepCount: number;
  onChange: () => void;
  onPreview: (step: RepairStep, discardRedo: boolean) => void;
};

export function DestinationStep({
  fields,
  mapping,
  totalRows,
  busy,
  redoCount,
  stepCount,
  onChange,
  onPreview,
}: Props) {
  const [operation, setOperation] = useState("trim");
  const [fieldId, setFieldId] = useState("");
  const [value, setValue] = useState("");
  const [from, setFrom] = useState("");
  const [record, setRecord] = useState("1");
  const [format, setFormat] = useState<DateFormat>("DD/MM/YYYY");
  const [discardRedo, setDiscardRedo] = useState(false);
  const field = fields.find(({ id }) => id === fieldId);
  const column = mapping[fieldId];
  const valueTooLarge =
    new TextEncoder().encode(value).length > 65536 ||
    new TextEncoder().encode(from).length > 65536;
  return (
    <form
      onChange={(event) => {
        onChange();
        if (!(
          event.target instanceof HTMLInputElement &&
          event.target.type === "checkbox"
        ))
          setDiscardRedo(false);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (
          busy ||
          column == null ||
          valueTooLarge ||
          stepCount >= 100 ||
          (redoCount > 0 && !discardRedo)
        )
          return;
        let step: RepairStep;
        switch (operation) {
          case "fill":
            step = { column, value };
            break;
          case "map-value":
            step = { operation, column, from, to: value };
            break;
          case "set-cell":
            step = { operation, column, rowId: `row:${Number(record)}`, value };
            break;
          case "date":
            if (field?.type !== "date") return;
            step = { column, format };
            break;
          default:
            step = { operation: "trim", column };
        }
        onPreview(step, discardRedo);
      }}
    >
      <p>
        Append one repair to the active steps. Bulk operations affect every
        matching value in the mapped source column. Cell replacement targets one
        stable source record, including records on other pages.
      </p>
      <fieldset
        className={styles.repairControls}
        disabled={busy || stepCount >= 100}
      >
        <legend>Proposed repair scope</legend>
        <label>
          Custom repair operation
          <select
            value={operation}
            onChange={(event) => {
              setOperation(event.target.value);
              setDiscardRedo(false);
            }}
          >
            <option value="trim">Trim whitespace</option>
            <option value="fill">Fill missing values</option>
            <option value="map-value">Map exact value</option>
            <option value="set-cell">Replace one cell</option>
            <option value="date">Convert date format</option>
          </select>
        </label>
        <label>
          Custom destination field
          <select
            required
            value={fieldId}
            onChange={(event) => {
              setFieldId(event.target.value);
              setDiscardRedo(false);
            }}
          >
            <option value="">Choose a mapped field</option>
            {fields
              .filter(
                ({ id, type }) =>
                  mapping[id] != null &&
                  (operation !== "date" || type === "date"),
              )
              .map(({ id, label }) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
          </select>
        </label>
        {operation === "set-cell" && (
          <label>
            Stable source record number
            <input
              type="number"
              required
              min={1}
              max={totalRows}
              step={1}
              value={record}
              onChange={(event) => setRecord(event.target.value)}
            />
          </label>
        )}
        {operation === "map-value" && (
          <label>
            Exact current value
            <input
              type="text"
              value={from}
              maxLength={65536}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
        )}
        {operation !== "trim" && operation !== "date" && (
          <label>
            Custom replacement value
            <input
              type="text"
              required={operation === "fill"}
              value={value}
              maxLength={65536}
              onChange={(event) => setValue(event.target.value)}
            />
          </label>
        )}
        {operation === "date" && (
          <label>
            Custom source date format
            <select
              value={format}
              onChange={(event) =>
                setFormat(
                  event.target.value === "DD/MM/YYYY"
                    ? "DD/MM/YYYY"
                    : "MM/DD/YYYY",
                )
              }
            >
              <option>DD/MM/YYYY</option>
              <option>MM/DD/YYYY</option>
            </select>
          </label>
        )}
        {operation === "date" && (
          <p>
            01/02/2026 means{" "}
            {format === "DD/MM/YYYY" ? "1 February 2026" : "2 January 2026"}.
            Invalid dates remain unchanged.
          </p>
        )}
        {redoCount > 0 && (
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={discardRedo}
              onChange={(event) => setDiscardRedo(event.target.checked)}
            />
            I confirm discarding {redoCount} redo steps if this repair is
            applied
          </label>
        )}
        <p>
          Preview compares original rows with the entire proposed recipe, up to
          50 examples. It is not an affected-row count. Unchanged repairs still
          consume one of 100 history slots.
        </p>
        {valueTooLarge && (
          <p role="alert">Values must fit within 64 KiB UTF-8.</p>
        )}
        <button
          type="submit"
          disabled={
            column == null ||
            (operation === "date" && field?.type !== "date") ||
            valueTooLarge ||
            (redoCount > 0 && !discardRedo)
          }
        >
          Preview custom repair
        </button>
      </fieldset>
      {stepCount >= 100 && (
        <p>
          100 active steps reached. Undo a step and explicitly discard redo to
          add a replacement repair.
        </p>
      )}
    </form>
  );
}
