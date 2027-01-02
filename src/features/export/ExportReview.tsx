import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { DestinationRecipe, Recipe } from "../../domain/recipe";
import type { ExportOptions, ReviewedExport } from "../../domain/export";
import styles from "../../app/workbench.module.css";

type Props = {
  busy: boolean;
  rejected: number;
  revision: number;
  result: ReviewedExport<Recipe | DestinationRecipe> | null;
  onChange: () => void;
  onPrepare: (options: ExportOptions) => void;
};

// URL lifetime follows the reviewed result; edits and commands revoke old downloads.
function ExportDownloads({
  result,
  revision,
}: {
  result: ReviewedExport<Recipe | DestinationRecipe>;
  revision: number;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    heading.current?.focus();
  }, [result]);
  useEffect(() => {
    const receipt = new Blob([JSON.stringify(result.receipt, null, 2) + "\n"], {
      type: "application/json",
    });
    const next = [result.clean, result.rejected, receipt].map((blob) =>
      URL.createObjectURL(blob),
    );
    setUrls(next);
    return () => next.forEach((url) => URL.revokeObjectURL(url));
  }, [result]);
  const { receipt } = result;
  return (
    <section aria-labelledby="receipt-heading">
      <h3 id="receipt-heading" tabIndex={-1} ref={heading}>
        Export receipt
      </h3>
      <p>
        Revision {revision} · {receipt.total} source rows = {receipt.accepted}{" "}
        accepted + {receipt.rejected} rejected. {receipt.issueCount} issues.{" "}
        {receipt.bytes.toLocaleString()} CSV bytes. {receipt.excluded} rejected
        rows were explicitly excluded during duplicate review.
      </p>
      <p>
        {receipt.mode === "spreadsheet"
          ? `Spreadsheet mode prefixed ${receipt.escapedCells} cells with an apostrophe. These exported strings differ from the validated values, including negative numbers.`
          : "Raw mode preserves mapped strings exactly. Do not open these files in a spreadsheet that evaluates formulas."}
      </p>
      {receipt.safetyExamples.length > 0 && (
        <div
          className={styles.tableScroll}
          role="region"
          aria-label="Export safety changes"
          tabIndex={0}
        >
          <table>
            <caption>
              Safety changes · first {receipt.safetyExamples.length} cells
            </caption>
            <thead>
              <tr>
                <th scope="col">Validated value</th>
                <th scope="col">Exported value</th>
              </tr>
            </thead>
            <tbody>
              {receipt.safetyExamples.map((example, index) => (
                <tr key={index}>
                  <td>
                    <bdi>{example.before}</bdi>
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
      <p>
        Accepted CSV contains the confirmed destination fields. The rejected
        report includes reason codes, current mapped values and original cells
        as JSON. Extra source columns remain in originals, but are omitted from
        accepted CSV.
      </p>
      <div className={styles.actions}>
        {urls[0] && (
          <a
            href={urls[0]}
            download={`${receipt.snapshot.recipe.version === 1 ? "inventory" : receipt.snapshot.destination.id}-r${revision}-${receipt.mode}.csv`}
          >
            Download accepted CSV ({receipt.accepted}{" "}
            {receipt.accepted === 1 ? "row" : "rows"})
          </a>
        )}
        {urls[1] && (
          <a
            href={urls[1]}
            download={`rejected-r${revision}-${receipt.mode}.csv`}
          >
            Download rejected report ({receipt.rejected}{" "}
            {receipt.rejected === 1 ? "row" : "rows"})
          </a>
        )}
        {urls[2] && (
          <a href={urls[2]} download={`receipt-r${revision}.json`}>
            Download receipt JSON
          </a>
        )}
      </div>
    </section>
  );
}

export function ExportReview({
  busy,
  rejected,
  revision,
  result,
  onChange,
  onPrepare,
}: Props) {
  const [mode, setMode] = useState<ExportOptions["mode"]>("spreadsheet");
  const [allowPartial, setAllowPartial] = useState(false);
  const [rawConfirmed, setRawConfirmed] = useState(false);
  return (
    <section
      className={`${styles.panel} ${styles.exportReview}`}
      aria-labelledby="export-heading"
    >
      <h2 id="export-heading" tabIndex={-1}>
        6. Review export
      </h2>
      <p>
        Exports are generated locally and revalidated before download. Complete
        export is blocked while issues remain. Nothing downloads until you
        choose a link.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (
            !busy &&
            (rejected === 0 || allowPartial) &&
            (mode !== "raw" || rawConfirmed)
          )
            onPrepare({ mode, allowPartial });
        }}
      >
        <fieldset disabled={busy}>
          <legend>Choose the exported representation</legend>
          <label>
            CSV safety mode
            <select
              value={mode}
              onChange={(event) => {
                setMode(event.target.value === "raw" ? "raw" : "spreadsheet");
                setRawConfirmed(false);
                onChange();
              }}
            >
              <option value="spreadsheet">
                Spreadsheet: protect formula-like cells
              </option>
              <option value="raw">Raw: exact strings, formula risk</option>
            </select>
          </label>
          <p>
            Spreadsheet mode adds an apostrophe to formula-like values,
            including negative numbers and leading control characters. CSV
            cannot force spreadsheet applications to retain leading zeroes or
            dates; import columns as text. Review the exact safety changes
            below.
          </p>
          {mode === "raw" && (
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={rawConfirmed}
                onChange={(event) => {
                  setRawConfirmed(event.target.checked);
                  onChange();
                }}
              />
              I understand raw CSV may execute formulas in spreadsheet apps
            </label>
          )}
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={allowPartial}
              onChange={(event) => {
                setAllowPartial(event.target.checked);
                onChange();
              }}
            />
            Export accepted rows plus a separate rejected-row report
          </label>
          {rejected > 0 && (
            <p>
              {rejected} rows still need attention. Choose the separate rejected
              report or repair them first.
            </p>
          )}
          <button
            className={styles.primary}
            type="submit"
            disabled={
              (rejected > 0 && !allowPartial) ||
              (mode === "raw" && !rawConfirmed)
            }
          >
            Prepare export for review
          </button>
        </fieldset>
      </form>
      {result && <ExportDownloads result={result} revision={revision} />}
    </section>
  );
}
