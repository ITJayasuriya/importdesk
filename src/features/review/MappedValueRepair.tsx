import { useEffect, useRef, useState } from "react";
import { INVENTORY_FIELDS, type InventoryField } from "../../domain/inventory";
import type { DateFormat, RepairPreview } from "../../domain/repair";
import styles from "../../app/workbench.module.css";

type Props = {
  busy: boolean;
  preview: RepairPreview | null;
  stepCount: number;
  totalRows: number;
  onCellPreview: (field: InventoryField, rowId: string, value: string) => void;
  onChange: () => void;
  onPreview: (field: InventoryField, value: string) => void;
  onValueMapPreview: (field: InventoryField, from: string, to: string) => void;
  onTrimPreview: (field: InventoryField) => void;
  onDatePreview: (format: DateFormat) => void;
  onApply: () => void;
};
export function MappedValueRepair({
  busy,
  preview,
  stepCount,
  totalRows,
  onCellPreview,
  onChange,
  onPreview,
  onDatePreview,
  onTrimPreview,
  onValueMapPreview,
  onApply,
}: Props) {
  const [operation, setOperation] = useState("fill");
  const [format, setFormat] = useState<DateFormat>("DD/MM/YYYY");
  const [field, setField] = useState<InventoryField>("label");
  const [record, setRecord] = useState("1");
  const [from, setFrom] = useState("");
  const [value, setValue] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const valueInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    valueInput.current?.setCustomValidity(
      new TextEncoder().encode(value).length > 65536
        ? "Replacement exceeds 64 KiB UTF-8."
        : "",
    );
  }, [value, operation]);
  useEffect(() => {
    if (stepCount > 0) heading.current?.focus();
  }, [stepCount]);
  return (
    <section
      aria-labelledby="repair-heading"
      className={`${styles.panel} ${styles.repairReview}`}
    >
      <h2 id="repair-heading" ref={heading} tabIndex={-1}>
        4. Repair mapped values
      </h2>
      <p>
        Edit one cell, fill missing cells, map exact values, trim whitespace or
        convert inspection dates using a source format you explicitly choose.
        Preview exact changes before applying.
      </p>
      <p>
        {stepCount} repair steps applied. Originals remain available above. This
        alpha keeps repairs in memory; use Recipe history above to undo or redo.
        Recipe download is available below.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (operation === "fill") onPreview(field, value);
          else if (operation === "trim") onTrimPreview(field);
          else if (operation === "map-value")
            onValueMapPreview(field, from, value);
          else if (operation === "set-cell")
            onCellPreview(field, `row:${Number(record)}`, value);
          else onDatePreview(format);
        }}
      >
        <fieldset disabled={busy || stepCount >= 100}>
          <legend>One explicit repair</legend>
          <label htmlFor="repair-operation">Repair operation</label>
          <select
            id="repair-operation"
            value={operation}
            onChange={(event) => {
              setOperation(event.target.value);
              onChange();
            }}
          >
            <option value="fill">Fill missing values</option>
            <option value="trim">Trim surrounding whitespace</option>
            <option value="map-value">Map exact value</option>
            <option value="set-cell">Edit one cell</option>
            <option value="date">Convert inspection dates</option>
          </select>
          {operation === "date" && (
            <>
              <p>
                Only exact, valid two-digit slash dates change to YYYY-MM-DD.
                ISO dates, missing cells and invalid dates stay unchanged and
                are checked again after apply. The chosen format applies to
                every matching inspection date; mixed formats need separate
                review.
              </p>
              <label htmlFor="date-format">Source date format</label>
              <select
                id="date-format"
                value={format}
                onChange={(event) => {
                  if (
                    event.target.value === "DD/MM/YYYY" ||
                    event.target.value === "MM/DD/YYYY"
                  )
                    setFormat(event.target.value);
                  onChange();
                }}
              >
                <option value="DD/MM/YYYY">
                  DD/MM/YYYY — 01/02/2026 means 1 February
                </option>
                <option value="MM/DD/YYYY">
                  MM/DD/YYYY — 01/02/2026 means 2 January
                </option>
              </select>
              <p>
                With {format}, 01/02/2026 becomes{" "}
                {format === "DD/MM/YYYY"
                  ? "2026-02-01 (1 February)"
                  : "2026-01-02 (2 January)"}
                .
              </p>
              <button type="submit">Preview date conversion</button>
            </>
          )}
          {operation !== "date" && (
            <div className={styles.actions}>
              <div>
                <label htmlFor="repair-field">Destination field</label>
                <select
                  id="repair-field"
                  value={field}
                  onChange={(event) => {
                    const selected = INVENTORY_FIELDS.find(
                      ({ id }) => id === event.target.value,
                    );
                    if (selected) setField(selected.id);
                    onChange();
                  }}
                >
                  {INVENTORY_FIELDS.map(({ id, label }) => (
                    <option key={id} value={id}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              {operation === "set-cell" && (
                <div>
                  <label htmlFor="repair-record">Source record number</label>
                  <input
                    id="repair-record"
                    type="number"
                    min={1}
                    max={totalRows}
                    step={1}
                    required
                    value={record}
                    aria-describedby="cell-edit-help"
                    onChange={(event) => {
                      setRecord(event.target.value);
                      onChange();
                    }}
                  />
                </div>
              )}
              {operation === "map-value" && (
                <div>
                  <label htmlFor="repair-from">Exact current value</label>
                  <input
                    id="repair-from"
                    type="text"
                    value={from}
                    maxLength={65536}
                    onChange={(event) => {
                      setFrom(event.target.value);
                      onChange();
                    }}
                  />
                </div>
              )}
              {(operation === "fill" ||
                operation === "map-value" ||
                operation === "set-cell") && (
                <div>
                  <label htmlFor="repair-value">Replacement value</label>
                  <input
                    id="repair-value"
                    ref={valueInput}
                    type="text"
                    value={value}
                    maxLength={65536}
                    onChange={(event) => {
                      setValue(event.target.value);
                      onChange();
                    }}
                    required={operation === "fill"}
                  />
                </div>
              )}
              {operation === "map-value" && (
                <p>
                  Replace every exact current match in this mapped field. Case
                  and whitespace matter; empty matches include present empty
                  cells, not absent cells. An empty replacement clears matching
                  values. Apply rechecks all inventory rules, including
                  duplicate keys.
                </p>
              )}
              {operation === "set-cell" && (
                <p id="cell-edit-help">
                  Choose the record number shown in the original source table,
                  not its physical line number. Only this mapped cell changes;
                  whitespace and leading zeroes are preserved. An empty
                  replacement clears it. Excluded records must be restored with
                  undo before editing. Preview shows the current value and
                  original source line; apply rechecks all rules.
                </p>
              )}
              {operation === "trim" && (
                <p>
                  Trim leading and trailing whitespace in every cell of this
                  mapped field. Internal spaces and leading zeroes stay intact.
                  Trimming keys may create duplicates; apply rechecks all
                  inventory rules.
                </p>
              )}
              <button
                type="submit"
                disabled={operation === "fill" && !value.trim()}
              >
                {operation === "trim"
                  ? "Preview trimming"
                  : operation === "map-value"
                    ? "Preview value mapping"
                    : operation === "set-cell"
                      ? "Preview cell edit"
                      : "Preview replacement"}
              </button>
            </div>
          )}
        </fieldset>
      </form>
      {preview && (
        <section aria-labelledby="preview-heading">
          <h3 id="preview-heading">Before / after inspection</h3>
          <p>
            {preview.affected} cells will change. Showing up to 50 examples.
            Unchanged values are omitted. Applying rechecks every inventory
            rule.
          </p>
          {preview.examples.length > 0 && (
            <div
              className={styles.tableScroll}
              role="region"
              aria-label="Repair preview examples"
              tabIndex={0}
            >
              <table>
                <caption>Proposed replacement · original source lines</caption>
                <thead>
                  <tr>
                    <th scope="col">Record</th>
                    <th scope="col">Source line</th>
                    <th scope="col">Before</th>
                    <th scope="col">After</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.examples.map((example) => (
                    <tr key={example.rowId}>
                      <th scope="row">{example.rowId.slice(4)}</th>
                      <td>{example.sourceLine}</td>
                      <td>
                        <bdi>
                          {example.before === null
                            ? "(missing)"
                            : example.before === ""
                              ? "(empty)"
                              : example.before}
                        </bdi>
                      </td>
                      <td>
                        <bdi>
                          {example.after === "" ? "(empty)" : example.after}
                        </bdi>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <button
            className={styles.primary}
            disabled={busy || preview.affected === 0}
            onClick={onApply}
          >
            Apply {preview.affected} replacements
          </button>
        </section>
      )}
    </section>
  );
}
