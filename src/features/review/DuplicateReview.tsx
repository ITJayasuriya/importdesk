import { useLayoutEffect, useRef, type ReactNode } from "react";
import type { SourceRow } from "../../domain/csv";
import type { DuplicatePage, DuplicatePreview } from "../../domain/duplicates";
import styles from "../../app/workbench.module.css";

type Props = {
  idPrefix?: string;
  controls?: ReactNode;
  selectionBlocked?: boolean;
  headers: string[];
  busy: boolean;
  stepCount: number;
  result: DuplicatePage | null;
  preview: DuplicatePreview | null;
  onPage: (page: number) => void;
  onPreview: (rowId: string) => void;
  onApply: () => void;
};

export function DuplicateReview({
  idPrefix = "duplicates",
  controls,
  selectionBlocked = false,
  headers,
  busy,
  stepCount,
  result,
  preview,
  onPage,
  onPreview,
  onApply,
}: Props) {
  const resultsHeading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (result) resultsHeading.current?.focus();
  }, [result]);
  const focus = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (preview) focus.current?.focus();
  }, [preview]);
  function table(rows: SourceRow[], caption: string, selectable = false) {
    const width = rows.reduce(
      (count, row) => Math.max(count, row.cells.length),
      headers.length,
    );
    return (
      <div
        className={styles.tableScroll}
        role="region"
        aria-label={caption}
        tabIndex={0}
      >
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Source line</th>
              {Array.from({ length: width }, (_, index) => (
                <th scope="col" key={index}>
                  {headers[index] ?? `Extra column ${index + 1}`}{" "}
                  <small>#{index + 1}</small>
                </th>
              ))}
              {selectable && <th scope="col">Explicit choice</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.rowId}>
                <th scope="row">{row.sourceLine}</th>
                {Array.from({ length: width }, (_, index) => (
                  <td key={index}>
                    <bdi>
                      {row.cells[index] === undefined
                        ? "(missing)"
                        : row.cells[index] === ""
                          ? "(empty)"
                          : row.cells[index]}
                    </bdi>
                  </td>
                ))}
                {selectable && (
                  <td>
                    <button
                      className={styles.duplicateChoice}
                      disabled={busy || stepCount >= 100 || selectionBlocked}
                      onClick={() => onPreview(row.rowId)}
                    >
                      Preview retaining line {row.sourceLine}
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <section
      aria-labelledby={`${idPrefix}-heading`}
      className={`${styles.panel} ${styles.repairReview}`}
    >
      <h2 id={`${idPrefix}-heading`} tabIndex={-1} ref={resultsHeading}>
        5. Review duplicate identifiers
      </h2>
      <p>
        Compare current repaired values in source order. Identifiers match
        exactly, including whitespace and leading zeroes. No row is selected
        automatically. A group may span several pages.
      </p>
      <p>
        Retain one row per group only after inspecting its alternatives. Other
        members remain in the original source and rejected-row report, marked
        DUPLICATE_EXCLUDED. They cannot enter the clean CSV. Retained rows still
        have to pass every validation rule.
      </p>
      {controls}
      <button disabled={busy} onClick={() => onPage(0)}>
        Review duplicate rows
      </button>
      {result && (
        <>
          <p>
            {result.total} unresolved members across {result.groups}{" "}
            {result.groups === 1 ? "group" : "groups"}. Showing at most 50 rows
            per page.
          </p>
          {result.total === 0 ? (
            <p>No unresolved duplicate identifiers.</p>
          ) : (
            <>
              {table(result.rows, "Unresolved duplicate members", true)}
              <nav aria-label="Duplicate pages" className={styles.actions}>
                <button
                  disabled={busy || result.page === 0}
                  onClick={() => onPage(result.page - 1)}
                >
                  Previous duplicate page
                </button>
                <span>
                  Page {result.page + 1} of {Math.ceil(result.total / 50)}
                </span>
                <button
                  disabled={busy || (result.page + 1) * 50 >= result.total}
                  onClick={() => onPage(result.page + 1)}
                >
                  Next duplicate page
                </button>
              </nav>
            </>
          )}
        </>
      )}
      {preview && (
        <section aria-labelledby={`${idPrefix}-preview-heading`}>
          <h3 id={`${idPrefix}-preview-heading`} tabIndex={-1} ref={focus}>
            Inspect retained and excluded rows
          </h3>
          {table([preview.retained], "Row to retain")}
          <p>
            {preview.affected}{" "}
            {preview.affected === 1 ? "row will" : "rows will"} be excluded from
            the clean CSV. Showing up to 50 examples; the choice applies to
            every other active member of this exact identifier group, including
            other pages. Originals remain unchanged. Use Recipe history to undo
            or redo this choice.
          </p>
          {table(preview.examples, "Rows to exclude")}
          <button
            className={styles.primary}
            disabled={busy || stepCount >= 100 || selectionBlocked}
            onClick={onApply}
          >
            Retain line {preview.retained.sourceLine} and exclude{" "}
            {preview.affected} {preview.affected === 1 ? "row" : "rows"}
          </button>
        </section>
      )}
    </section>
  );
}
