import { useEffect, useRef, useState } from "react";
import sample from "../../../fixtures/inventory.csv?raw";
import type { ImportOptions } from "../../domain/csv";
import type { Identity } from "../../worker/protocol";
import type { SourcePreviewData } from "./SourcePreview";
import styles from "../../app/workbench.module.css";

export type SelectedSource = { blob: Blob; name: string; selectionId: string };
type Props = {
  file: SelectedSource | null;
  source: (SourcePreviewData & { identity: Identity }) | null;
  busy: boolean;
  processing: boolean;
  status: string;
  error: string;
  onSelect: (blob: Blob, name: string) => void;
  onImport: (file: SelectedSource, options: ImportOptions) => void;
  onCancel: () => void;
};

export function SourceImport({
  file,
  source,
  busy,
  processing,
  status,
  error,
  onSelect,
  onImport,
  onCancel,
}: Props) {
  const [options, setOptions] = useState<ImportOptions>({
    delimiter: ",",
    header: true,
  });
  const errorFocus = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (error) errorFocus.current?.focus();
  }, [error]);
  return (
    <section
      aria-labelledby="import-heading"
      className={`${styles.panel} ${styles.sourceImport}`}
    >
      <h2 id="import-heading" tabIndex={-1}>
        1. Confirm your source
      </h2>
      <p>
        UTF-8 CSV · up to 20 MiB, 100,000 rows, 50 columns and 64 KiB per cell.
      </p>
      <div className={styles.actions}>
        <label>
          Choose CSV
          <input
            type="file"
            accept=".csv,.tsv,text/csv,text/tab-separated-values"
            disabled={busy}
            onChange={(event) => {
              const selected = event.target.files?.[0];
              if (selected) onSelect(selected, selected.name);
              event.target.value = "";
            }}
          />
        </label>
        <button
          disabled={busy}
          onClick={() => onSelect(new Blob([sample]), "inventory.csv")}
        >
          Try inventory sample
        </button>
      </div>
      {file && (
        <ImportSettings
          key={`${file.selectionId}:${source?.identity.sessionId}:${source?.identity.revision}`}
          file={file}
          sourceName={source?.name}
          busy={busy}
          options={options}
          onOptions={setOptions}
          onImport={onImport}
        />
      )}
      {processing && <button onClick={onCancel}>Cancel processing</button>}
      <p role="status">{status}</p>
      {error && (
        <p role="alert" tabIndex={-1} ref={errorFocus} className={styles.error}>
          {error}
        </p>
      )}
    </section>
  );
}

// Consent belongs to this selected file and open revision, not the whole workbench.
function ImportSettings({
  file,
  sourceName,
  busy,
  options,
  onOptions,
  onImport,
}: {
  file: SelectedSource;
  sourceName: string | undefined;
  busy: boolean;
  options: ImportOptions;
  onOptions: (options: ImportOptions) => void;
  onImport: Props["onImport"];
}) {
  const [confirmed, setConfirmed] = useState(false);
  const [replace, setReplace] = useState(false);
  const allowed = confirmed && (sourceName === undefined || replace);
  function changeOptions(options: ImportOptions) {
    setConfirmed(false);
    setReplace(false);
    onOptions(options);
  }
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!busy && allowed) onImport(file, options);
      }}
    >
      <p className={styles.filename}>
        Selected: <bdi>{file.name}</bdi>
      </p>
      <fieldset disabled={busy}>
        <legend>
          Import settings — explicitly confirm these for this file
        </legend>
        <div className={styles.actions}>
          <label>
            Delimiter
            <select
              value={options.delimiter}
              onChange={(event) => {
                const delimiter = event.target.value;
                if (
                  delimiter === "," ||
                  delimiter === ";" ||
                  delimiter === "\t"
                )
                  changeOptions({ ...options, delimiter });
              }}
            >
              <option value=",">Comma</option>
              <option value=";">Semicolon</option>
              <option value={"\t"}>Tab</option>
            </select>
          </label>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={options.header}
              onChange={(event) =>
                changeOptions({ ...options, header: event.target.checked })
              }
            />
            First row contains headers
          </label>
        </div>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          I confirm the delimiter and first-row setting
        </label>
        {sourceName !== undefined && (
          <>
            <p>
              Importing clears prepared downloads. After the new file succeeds,
              it replaces the open source <bdi>{sourceName}</bdi>, its mapping,
              repairs and undo/redo history. Download your original and recipe
              or save the session first. The saved copy on this device and files
              already downloaded stay unchanged. If import fails or is
              cancelled, the open source and repairs remain available.
            </p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={replace}
                onChange={(event) => setReplace(event.target.checked)}
              />
              I understand importing replaces the open workbench and unsaved
              repairs
            </label>
          </>
        )}
        <button className={styles.primary} disabled={!allowed} type="submit">
          Import source preview
        </button>
      </fieldset>
    </form>
  );
}
