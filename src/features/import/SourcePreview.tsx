import type { SourceRow } from "../../domain/csv";
import styles from "../../app/workbench.module.css";

export type SourcePreviewData = {
  name: string;
  headers: string[];
  total: number;
  rows: SourceRow[];
  page: number;
};

export function SourcePreview({
  source,
  busy,
  onPage,
}: {
  source: SourcePreviewData;
  busy: boolean;
  onPage: (page: number) => void;
}) {
  const pages = Math.ceil(source.total / 50);
  const sourceWidth = source.rows.reduce(
    (width, row) => Math.max(width, row.cells.length),
    source.headers.length,
  );
  return (
    <section aria-labelledby="source-heading" className={styles.panel}>
      <div className={styles.header}>
        <div>
          <h2 id="source-heading" tabIndex={-1}>
            2. Inspect original values
          </h2>
          <p>
            <bdi>{source.name}</bdi> · {source.total.toLocaleString()} rows ·
            original unchanged
          </p>
        </div>
        <span className={styles.stamp}>Source only</span>
      </div>
      <p>
        Whitespace and dates remain exactly as supplied. Empty cells show
        “(empty)”; absent fields show “(missing)”. The original table stays
        unchanged when repairs are applied.
      </p>
      <div
        role="region"
        aria-label="Scrollable source table"
        tabIndex={0}
        className={styles.tableScroll}
      >
        <table>
          <caption>
            Original source · rows {source.page * 50 + 1}–
            {Math.min((source.page + 1) * 50, source.total)} of {source.total}
          </caption>
          <thead>
            <tr>
              <th scope="col">Record</th>
              <th scope="col">Source line</th>
              {Array.from(
                {
                  length: sourceWidth,
                },
                (_, index) => (
                  <th scope="col" key={index}>
                    {source.headers[index] ?? `Extra column ${index + 1}`}{" "}
                    <small>#{index + 1}</small>
                  </th>
                ),
              )}
            </tr>
          </thead>
          <tbody>
            {source.rows.map((row) => (
              <tr key={row.rowId}>
                <th scope="row">{row.rowId.slice(4)}</th>
                <td>{row.sourceLine}</td>
                {Array.from(
                  {
                    length: sourceWidth,
                  },
                  (_, index) => (
                    <td key={index}>
                      <bdi>
                        {row.cells[index] === undefined
                          ? "(missing)"
                          : row.cells[index] === ""
                            ? "(empty)"
                            : row.cells[index]}
                      </bdi>
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav aria-label="Source pages" className={styles.actions}>
        <button
          disabled={busy || source.page === 0}
          onClick={() => onPage(source.page - 1)}
        >
          Previous page
        </button>
        <span>
          Page {source.page + 1} of {pages}
        </span>
        <button
          disabled={busy || source.page + 1 === pages}
          onClick={() => onPage(source.page + 1)}
        >
          Next page
        </button>
      </nav>
    </section>
  );
}
