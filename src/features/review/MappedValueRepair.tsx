import { useEffect, useRef, useState } from "react";
import { INVENTORY_FIELDS, type InventoryField } from "../../domain/inventory";
import type { DateFormat, RepairPreview } from "../../domain/repair";
import styles from "../../app/workbench.module.css";

type Props = {
  busy: boolean;
  preview: RepairPreview | null;
  stepCount: number;
  onChange: () => void;
  onPreview: (field: InventoryField, value: string) => void;
  onTrimPreview: (field: InventoryField) => void;
  onDatePreview: (format: DateFormat) => void;
  onApply: () => void;
};
export function MappedValueRepair({
  busy,
  preview,
  stepCount,
  onChange,
  onPreview,
  onDatePreview,
  onTrimPreview,
  onApply,
}: Props) {
  const [operation, setOperation] = useState("fill");
  const [format, setFormat] = useState<DateFormat>("DD/MM/YYYY");
  const [field, setField] = useState<InventoryField>("label");
  const [value, setValue] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (stepCount > 0) heading.current?.focus();
  }, [stepCount]);
  return (
    <section aria-labelledby="repair-heading" className={styles.panel}>
      <h2 id="repair-heading" ref={heading} tabIndex={-1}>
        4. Repair mapped values
      </h2>
      <p>
        Fill missing cells, trim surrounding whitespace or convert inspection
        dates using a source format you explicitly choose. Preview exact changes
        before applying.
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
              {operation === "fill" && (
                <div>
                  <label htmlFor="repair-value">Replacement value</label>
                  <input
                    id="repair-value"
                    type="text"
                    value={value}
                    maxLength={65536}
                    onChange={(event) => {
                      setValue(event.target.value);
                      onChange();
                    }}
                    required
                  />
                </div>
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
                    <th scope="col">Source line</th>
                    <th scope="col">Before</th>
                    <th scope="col">After</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.examples.map((example) => (
                    <tr key={example.rowId}>
                      <th scope="row">{example.sourceLine}</th>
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
                        <bdi>{example.after}</bdi>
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
