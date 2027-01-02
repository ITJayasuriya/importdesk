import { useLayoutEffect, useRef, useState } from "react";
import {
  ISSUE_CODES,
  type IssueFilter,
  type IssuePage,
} from "../../domain/issues";
import type { DestinationField } from "../../domain/destination-schema";
import styles from "../../app/workbench.module.css";

type Props<FieldId extends string> = {
  fields: readonly (DestinationField & { id: FieldId })[];
  destinationLabel?: string;
  idPrefix?: string;
  busy: boolean;
  result: IssuePage<FieldId> | null;
  onPage: (page: number, filter: IssueFilter<FieldId>) => void;
  onChange: () => void;
};
const value = (text: string | null) =>
  text === null ? "(missing)" : text === "" ? "(empty)" : text;
export function IssueReview<FieldId extends string>({
  fields,
  destinationLabel = "inventory",
  idPrefix = "issue",
  busy,
  result,
  onPage,
  onChange,
}: Props<FieldId>) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (result) heading.current?.focus();
  }, [result]);
  const [filter, setFilter] = useState<IssueFilter<FieldId>>({
    field: null,
    code: null,
  });
  const pages = result ? Math.max(1, Math.ceil(result.total / 50)) : 1;
  return (
    <section
      aria-labelledby={`${idPrefix}s-heading`}
      className={`${styles.panel} ${styles.repairReview}`}
    >
      <h2 id={`${idPrefix}s-heading`} ref={heading} tabIndex={-1}>
        Browse every {destinationLabel} issue
      </h2>
      <p>
        Inspect current values in source order, 50 issues per page. Record IDs
        identify logical CSV records; source lines include quoted newlines.
        Original values remain unchanged.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          onPage(0, filter);
        }}
      >
        <fieldset disabled={busy}>
          <legend>Filter issues</legend>
          <div className={styles.mappingGrid}>
            <div>
              <label htmlFor={`${idPrefix}-field`}>Issue destination</label>
              <select
                id={`${idPrefix}-field`}
                value={filter.field ?? ""}
                onChange={(event) => {
                  const field =
                    fields.find(({ id }) => id === event.target.value)?.id ??
                    null;
                  setFilter({ ...filter, field });
                  onChange();
                }}
              >
                <option value="">All destinations</option>
                {fields.map(({ id, label }) => (
                  <option key={id} value={id}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`${idPrefix}-code`}>Issue reason</label>
              <select
                id={`${idPrefix}-code`}
                value={filter.code ?? ""}
                onChange={(event) => {
                  const code =
                    ISSUE_CODES.find((code) => code === event.target.value) ??
                    null;
                  setFilter({ ...filter, code });
                  onChange();
                }}
              >
                <option value="">All reasons</option>
                {ISSUE_CODES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                    {result ? ` (${result.byCode[code]} overall)` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className={styles.actions}>
            <button type="submit">Browse matching issues</button>
          </div>
        </fieldset>
      </form>
      {filter.code && (
        <p>
          Selected reason: {filter.code}
          {result ? ` · ${result.byCode[filter.code]} overall` : ""}.
        </p>
      )}
      {result && (
        <>
          <p>
            {result.total} matching issues. Counts beside reasons cover all
            destinations and rows, including explicit duplicate exclusions.
          </p>
          {result.total === 0 ? (
            <p>No issues match these filters.</p>
          ) : (
            <>
              <div
                className={styles.tableScroll}
                role="region"
                aria-label={`All ${destinationLabel} issues`}
                tabIndex={0}
              >
                <table>
                  <caption>
                    {destinationLabel} issues · original → current
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Record ID</th>
                      <th scope="col">Source line</th>
                      <th scope="col">Destination</th>
                      <th scope="col">Reason</th>
                      <th scope="col">Original value</th>
                      <th scope="col">Current value</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.issues.map((issue) => (
                      <tr key={`${issue.rowId}:${issue.field}`}>
                        <th scope="row">{issue.rowId}</th>
                        <td>{issue.sourceLine}</td>
                        <td>{issue.field}</td>
                        <td>{issue.code}</td>
                        <td>
                          <bdi>{value(issue.originalValue)}</bdi>
                        </td>
                        <td>
                          <bdi>{value(issue.rawValue)}</bdi>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <nav aria-label="Issue pages" className={styles.actions}>
                <button
                  disabled={busy || result.page === 0}
                  onClick={() => onPage(result.page - 1, filter)}
                >
                  Previous issue page
                </button>
                <span>
                  Page {result.page + 1} of {pages}
                </span>
                <button
                  disabled={busy || result.page + 1 >= pages}
                  onClick={() => onPage(result.page + 1, filter)}
                >
                  Next issue page
                </button>
              </nav>
            </>
          )}
        </>
      )}
    </section>
  );
}
