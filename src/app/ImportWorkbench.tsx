import { SavedSessionPanel } from "../features/sessions/SavedSessionPanel";
import { DiagnosticDownload } from "../features/diagnostics/DiagnosticDownload";
import type { DiagnosticErrorCode } from "../domain/diagnostics";
import type { SessionSnapshot } from "../storage/session-snapshot";
import { DestinationReplay } from "../features/history/DestinationReplay";
import { DestinationInspection } from "../features/import/DestinationInspection";
import { INVENTORY_FIELDS } from "../domain/inventory";
import { IssueReview } from "../features/review/IssueReview";
import type { IssuePage } from "../domain/issues";
import { useEffect, useRef, useState } from "react";
import { RecipeHistory } from "../features/history/RecipeHistory";
import { RecipeReview } from "../features/history/RecipeReview";
import { DuplicateReview } from "../features/review/DuplicateReview";
import type { DuplicatePage, DuplicatePreview } from "../domain/duplicates";
import { ExportReview } from "../features/export/ExportReview";
import type { ReviewedExport } from "../domain/export";
import { MappedValueRepair } from "../features/review/MappedValueRepair";
import type { RepairPreview } from "../domain/repair";
import { InventoryMapping } from "../features/import/InventoryMapping";
import type { Mapping } from "../domain/inventory";
import type { InventoryResult } from "../domain/validation";
import sample from "../../fixtures/inventory.csv?raw";
import type { ImportOptions, SourceRow } from "../domain/csv";
import {
  matchesReply,
  type Identity,
  type Reply,
  type Request,
} from "../worker/protocol";
import styles from "./workbench.module.css";

// Inventory operators inspect exact source values before mapping; the table is the focal surface.
// Paper/graphite, blue actions, border-led depth, system type and 4px spacing follow IMPLEMENTATION.md.
export function ImportWorkbench() {
  const worker = useRef<Worker | null>(null);
  const active = useRef<Identity | null>(null);
  const commitFocus = useRef<string | null>(null);
  const errorFocus = useRef<HTMLParagraphElement>(null);
  const [file, setFile] = useState<{ blob: Blob; name: string } | null>(null);
  const [options, setOptions] = useState<ImportOptions>({
    delimiter: ",",
    header: true,
  });
  const [confirmed, setConfirmed] = useState(false);
  const [processing, setBusy] = useState(false);
  const [storing, setStoring] = useState(false);
  const busy = processing || storing;
  const [sessionSnapshot, setSessionSnapshot] =
    useState<SessionSnapshot | null>(null);
  const [status, setStatus] = useState(
    "Choose a CSV or try the synthetic inventory.",
  );
  const [error, setError] = useState("");
  const [diagnosticCode, setDiagnosticCode] =
    useState<DiagnosticErrorCode>("NONE");
  const [source, setSource] = useState<{
    identity: Identity;
    name: string;
    headers: string[];
    total: number;
    rows: SourceRow[];
    page: number;
  } | null>(null);
  const [destinationInspection, setDestinationInspection] = useState<
    | (Reply & {
        type: "destination_recipe_inspected" | "destination_schema_inspected";
      })
    | null
  >(null);
  const [customSession, setCustomSession] = useState<Extract<
    Reply,
    { type: "destination_recipe_committed" }
  > | null>(null);
  const [customPreview, setCustomPreview] = useState<Extract<
    Reply,
    { type: "destination_recipe_preview" }
  > | null>(null);
  const [customDuplicates, setCustomDuplicates] =
    useState<DuplicatePage | null>(null);
  const [customIssues, setCustomIssues] = useState<
    import("../domain/issues").IssuePage<string> | null
  >(null);
  const [customExport, setCustomExport] = useState<
    Extract<Reply, { type: "destination_exported" }>["result"] | null
  >(null);
  const [issues, setIssues] = useState<IssuePage | null>(null);
  const [validation, setValidation] = useState<InventoryResult | null>(null);
  const importingName = useRef("");
  const [mapping, setMapping] = useState<Mapping | null>(null);
  const [preview, setPreview] = useState<{
    id: string;
    result: RepairPreview;
  } | null>(null);
  const [exportResult, setExportResult] = useState<ReviewedExport | null>(null);
  const [duplicates, setDuplicates] = useState<DuplicatePage | null>(null);
  const [duplicatePreview, setDuplicatePreview] = useState<{
    id: string;
    result: DuplicatePreview;
  } | null>(null);
  const [recipeFile, setRecipeFile] = useState<Blob | null>(null);
  const [recipePreview, setRecipePreview] = useState<Extract<
    Reply,
    { type: "recipe_preview" }
  > | null>(null);
  const [stepCount, setStepCount] = useState(0);
  const [redoCount, setRedoCount] = useState(0);
  const [discardRedo, setDiscardRedo] = useState(false);

  useEffect(() => {
    const instance = new Worker(
      new URL("../worker/import.worker.ts", import.meta.url),
      { type: "module" },
    );
    worker.current = instance;
    const fail = (message: string, code: DiagnosticErrorCode) => {
      commitFocus.current = null;
      setBusy(false);
      setError(message);
      setDiagnosticCode(code);
    };
    instance.onmessage = (event: MessageEvent<Reply>) => {
      const reply = event.data;
      if (!active.current || !matchesReply(reply, active.current)) return;
      if (reply.type === "progress") {
        setStatus(`Reading source: ${reply.rows.toLocaleString()} rows…`);
        return;
      }
      setBusy(false);
      if (reply.type === "error") {
        fail(reply.message, reply.code);
        return;
      }
      if (reply.type === "cancelled") {
        commitFocus.current = null;
        setStatus("Processing cancelled. No partial result was accepted.");
        return;
      }
      if (
        reply.type === "destination_schema_inspected" ||
        reply.type === "destination_recipe_inspected"
      ) {
        setDestinationInspection(reply);
        setStatus(
          `Destination inspection ready: ${reply.issues.total} issues. Active destination and repairs unchanged.`,
        );
        return;
      }
      if (reply.type === "destination_recipe_preview") {
        setCustomPreview(reply);
        setStatus(
          `Custom recipe preview ready: ${reply.result.rejected} rejected rows. Current repairs unchanged.`,
        );
        return;
      }
      if (reply.type === "session_prepared") {
        setSessionSnapshot(reply.snapshot);
        setStatus(
          "Session prepared. Review backups and choose Save prepared session.",
        );
        return;
      }
      if (reply.type === "session_restored") {
        setCustomSession({ ...reply, type: "destination_recipe_committed" });
        setMapping(null);
        setValidation(null);
        setFile(null);
        setConfirmed(false);
        setStepCount(reply.stepCount);
        setRedoCount(reply.redoCount);
        setDiscardRedo(false);
        setDuplicates(null);
        setSource({
          identity: { ...active.current, revision: reply.newRevision },
          name: reply.snapshotName,
          headers: reply.headers,
          total: reply.total,
          rows: reply.rows,
          page: 0,
        });
        setStatus(
          `Saved session reopened: ${reply.total} rows; ${reply.stepCount} active steps; ${reply.redoCount} redo steps. Original unchanged.`,
        );
        commitFocus.current = "saved-session-heading";
        return;
      }
      if (reply.type === "destination_recipe_committed") {
        setCustomSession(reply);
        setMapping(null);
        setValidation(null);
        setSource(
          (previous) =>
            previous && {
              ...previous,
              identity: { ...previous.identity, revision: reply.newRevision },
            },
        );
        setStatus(
          `Custom destination updated: ${reply.stepCount} active steps; ${reply.result.rejected} rejected rows. Original unchanged.`,
        );
        return;
      }
      if (reply.type === "destination_exported") {
        setCustomExport(reply.result);
        setStatus("Custom export ready for review.");
        return;
      }
      if (reply.type === "destination_duplicates") {
        setCustomDuplicates(reply.result);
        setStatus(
          `Custom destination: ${reply.result.total} unresolved duplicate members.`,
        );
        return;
      }
      if (reply.type === "destination_issues") {
        setCustomIssues(reply.result);
        setStatus(`Custom destination: ${reply.result.total} matching issues.`);
        return;
      }
      if (
        reply.type === "recipe_downloaded" ||
        reply.type === "destination_recipe_downloaded"
      ) {
        setRecipeFile(reply.file);
        setStatus(
          "Recipe ready. Choose Download recipe JSON to save it locally.",
        );
        return;
      }
      if (reply.type === "recipe_preview") {
        setRecipePreview(reply);
        setStatus(
          `Recipe preview ready: ${reply.stepCount} steps; ${reply.result.rejected} rejected rows. Current repairs unchanged.`,
        );
        return;
      }
      if (reply.type === "issues") {
        setIssues(reply.result);
        setStatus(
          `Issue page ${reply.result.page + 1} ready: ${reply.result.total} matching issues.`,
        );
        return;
      }
      if (reply.type === "duplicates") {
        setDuplicates(reply.result);
        setStatus(
          `Duplicate review: ${reply.result.total} members across ${reply.result.groups} exact-ID groups.`,
        );
        return;
      }
      if (reply.type === "duplicate_preview") {
        setDuplicatePreview({ id: reply.requestId, result: reply.preview });
        setStatus(
          `Duplicate preview ready: retain source line ${reply.preview.retained.sourceLine}; exclude ${reply.preview.affected} rows.`,
        );
        return;
      }
      if (reply.type === "repair_preview") {
        setPreview({ id: reply.requestId, result: reply.preview });
        setStatus(
          `Repair preview ready: ${reply.preview.affected} cells will change.`,
        );
        return;
      }
      if (reply.type === "repair_committed") {
        setCustomSession(null);
        setSource(
          (previous) =>
            previous && {
              ...previous,
              identity: { ...previous.identity, revision: reply.newRevision },
            },
        );
        setDuplicates(null);
        setValidation(reply.result);
        setStepCount(reply.stepCount);
        setRedoCount(reply.redoCount);
        setDiscardRedo(false);
        setStatus(
          commitFocus.current === "history-heading"
            ? `Recipe history updated. ${reply.stepCount} active steps; ${reply.redoCount} redo steps. ${reply.result.rejected} rows still need attention. Original unchanged.`
            : `Repair applied. ${reply.result.rejected} rows still need attention. Original unchanged.`,
        );
        return;
      }
      if (reply.type === "exported") {
        setExportResult(reply.result);
        setStatus("Export ready for review. Choose each download below.");
        return;
      }
      if (reply.type === "validated") {
        setValidation(reply.result);
        setStatus(
          `Inventory check complete: ${reply.result.rejected} rows need attention.`,
        );
        return;
      }
      if (reply.type === "imported") {
        setCustomSession(null);
        setValidation(null);
        setMapping(null);
        setStepCount(0);
        setRedoCount(0);
        setDiscardRedo(false);
        setDuplicates(null);
        setSource({
          identity: active.current,
          name: importingName.current,
          headers: reply.headers,
          total: reply.total,
          rows: reply.rows,
          page: 0,
        });
        setStatus(
          `${reply.total.toLocaleString()} source rows ready. Values have not been repaired.`,
        );
      } else if (reply.type === "page") {
        setSource(
          (previous) =>
            previous && { ...previous, rows: reply.rows, page: reply.page },
        );
        setStatus(`Source page ${reply.page + 1} ready.`);
      }
    };
    instance.onerror = () =>
      fail(
        "The worker stopped unexpectedly. Reload and select the original file again; the saved copy, if any, is unchanged.",
        "WORKER",
      );
    return () => {
      active.current = null;
      instance.terminate();
      worker.current = null;
    };
  }, []);

  useEffect(() => {
    if (error) errorFocus.current?.focus();
  }, [error]);

  useEffect(() => {
    if (commitFocus.current) {
      document.getElementById(commitFocus.current)?.focus();
      commitFocus.current = null;
    }
  }, [source?.identity.revision]);

  function send(request: Request) {
    setDiagnosticCode("NONE");
    setSessionSnapshot(null);
    commitFocus.current = null;
    setCustomPreview(null);
    setCustomExport(null);
    setCustomIssues(null);
    if (
      request.type !== "GET_DESTINATION_DUPLICATES" &&
      request.type !== "PREVIEW_DESTINATION_DUPLICATE"
    )
      setCustomDuplicates(null);
    setDestinationInspection(null);
    if (request.type !== "GET_ISSUES") setIssues(null);
    setRecipeFile(null);
    setRecipePreview(null);
    setExportResult(null);
    active.current = {
      requestId: request.requestId,
      sessionId: request.sessionId,
      revision: request.revision,
    };
    setPreview(null);
    setDuplicatePreview(null);
    setError("");
    setBusy(true);
    worker.current?.postMessage(request);
  }
  function select(blob: Blob, name: string) {
    setFile({ blob, name });
    setConfirmed(false);
    setError("");
    setStatus("Confirm the delimiter and first-row setting before importing.");
  }
  function changePage(page: number) {
    if (!source) return;
    send({
      ...source.identity,
      requestId: crypto.randomUUID(),
      type: "GET_ROWS",
      page,
    });
  }
  const pages = source ? Math.ceil(source.total / 50) : 0;
  const sourceWidth =
    source?.rows.reduce(
      (width, row) => Math.max(width, row.cells.length),
      source.headers.length,
    ) ?? 0;
  return (
    <main className={styles.workbench}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>
            Private CSV workbench · source preview alpha
          </p>
          <h1>ImportDesk</h1>
        </div>
        <a href="https://github.com/ITJayasuriya/importdesk">
          Source & contribution guide
        </a>
      </header>
      <p className={styles.intro}>
        Inspect the source before an inventory import. Files stay in this
        browser’s memory unless you explicitly save on this device below.
        Refreshing clears unsaved changes. Nothing is uploaded.
      </p>
      <section aria-labelledby="import-heading" className={styles.panel}>
        <h2 id="import-heading">1. Confirm your source</h2>
        <p>
          UTF-8 CSV · up to 20 MiB, 100,000 rows, 50 columns and 64 KiB per
          cell.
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
                if (selected) select(selected, selected.name);
              }}
            />
          </label>
          <button
            disabled={busy}
            onClick={() => select(new Blob([sample]), "inventory.csv")}
          >
            Try inventory sample
          </button>
        </div>
        {file && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!confirmed) return;
              importingName.current = file.name;
              setStatus("Reading source…");
              send({
                type: "IMPORT",
                sessionId: crypto.randomUUID(),
                requestId: crypto.randomUUID(),
                revision: 0,
                file: file.blob,
                options,
              });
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
                        setOptions({ ...options, delimiter });
                      setConfirmed(false);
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
                    onChange={(event) => {
                      setOptions({ ...options, header: event.target.checked });
                      setConfirmed(false);
                    }}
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
              <button
                className={styles.primary}
                disabled={!confirmed}
                type="submit"
              >
                Import source preview
              </button>
            </fieldset>
          </form>
        )}
        {processing && (
          <button
            onClick={() => {
              if (active.current) send({ ...active.current, type: "CANCEL" });
            }}
          >
            Cancel processing
          </button>
        )}
        <p role="status">{status}</p>
        {error && (
          <p
            role="alert"
            tabIndex={-1}
            ref={errorFocus}
            className={styles.error}
          >
            {error}
          </p>
        )}
      </section>
      {source && (
        <section aria-labelledby="source-heading" className={styles.panel}>
          <div className={styles.header}>
            <div>
              <h2 id="source-heading">2. Inspect original values</h2>
              <p>
                <bdi>{source.name}</bdi> · {source.total.toLocaleString()} rows
                · original unchanged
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
                {Math.min((source.page + 1) * 50, source.total)} of{" "}
                {source.total}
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
              onClick={() => changePage(source.page - 1)}
            >
              Previous page
            </button>
            <span>
              Page {source.page + 1} of {pages}
            </span>
            <button
              disabled={busy || source.page + 1 === pages}
              onClick={() => changePage(source.page + 1)}
            >
              Next page
            </button>
          </nav>
        </section>
      )}
      {source && (
        <DestinationInspection
          key={`destination:${source.identity.sessionId}:${source.identity.revision}`}
          headers={source.headers}
          busy={busy}
          stepCount={customSession?.stepCount ?? stepCount}
          preview={
            customPreview?.origin === "PREVIEW_DESTINATION_SCHEMA"
              ? customPreview
              : null
          }
          onPreview={(text, mapping) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_DESTINATION_SCHEMA",
              text,
              mapping,
            })
          }
          onApply={() => {
            if (customPreview?.origin !== "PREVIEW_DESTINATION_SCHEMA") return;
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "COMMIT_DESTINATION_RECIPE",
              previewId: customPreview.requestId,
              replaceCurrent: true,
            });
            commitFocus.current = "custom-step-heading";
          }}
          result={destinationInspection}
          onChange={() => {
            setDestinationInspection(null);
            setCustomPreview(null);
          }}
          onInspect={(text, mapping, page, filter) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "INSPECT_DESTINATION_SCHEMA",
              text,
              mapping,
              page,
              filter,
            })
          }
        />
      )}
      {source && (
        <DestinationReplay
          source={source}
          busy={busy}
          customSession={customSession}
          customPreview={
            customPreview?.origin === "PREVIEW_DESTINATION_SCHEMA"
              ? null
              : customPreview
          }
          customIssues={customIssues}
          customDuplicates={customDuplicates}
          onDuplicatesChange={() => {
            setCustomDuplicates(null);
            setCustomPreview(null);
          }}
          customExport={customExport}
          stepCount={stepCount}
          recipeFile={recipeFile}
          onSend={send}
          onChange={() => {
            setCustomPreview(null);
            setRecipeFile(null);
          }}
          onIssuesChange={() => setCustomIssues(null)}
          onExportChange={() => setCustomExport(null)}
          onFocus={(id) => {
            commitFocus.current = id;
          }}
        />
      )}
      {source && !customSession && (
        <InventoryMapping
          key={`mapping:${source.identity.sessionId}`}
          headers={source.headers}
          busy={busy}
          result={validation}
          onChange={() => {
            setRecipeFile(null);
            setRecipePreview(null);
            setExportResult(null);
            setIssues(null);
            setValidation(null);
            setMapping(null);
            setSessionSnapshot(null);
            setDiscardRedo(false);
            setDuplicates(null);
            setDuplicatePreview(null);
            setPreview(null);
          }}
          onValidate={(mapping: Mapping) => {
            setMapping(mapping);
            setIssues(null);
            setValidation(null);
            setStatus("Checking inventory values…");
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "VALIDATE_INVENTORY",
              mapping,
            });
          }}
        />
      )}
      {source && mapping && validation && (
        <IssueReview
          fields={INVENTORY_FIELDS}
          key={`issues:${source.identity.sessionId}:${source.identity.revision}`}
          busy={busy}
          result={issues}
          onChange={() => setIssues(null)}
          onPage={(page, filter) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "GET_ISSUES",
              mapping,
              page,
              filter,
            })
          }
        />
      )}
      {source && mapping && validation && (
        <RecipeHistory
          busy={busy}
          stepCount={stepCount}
          redoCount={redoCount}
          discardRedo={discardRedo}
          onConsent={setDiscardRedo}
          onMove={(direction) => {
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "MOVE_HISTORY",
              direction,
              mapping,
            });
            commitFocus.current = "history-heading";
          }}
        />
      )}
      {source && mapping && validation && (
        <MappedValueRepair
          key={`repair:${source.identity.sessionId}`}
          busy={busy || (redoCount > 0 && !discardRedo)}
          stepCount={stepCount}
          totalRows={source.total}
          onCellPreview={(field, rowId, value) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_CELL",
              mapping,
              field,
              rowId,
              value,
            })
          }
          preview={preview?.result ?? null}
          onChange={() => {
            setPreview(null);
            setDuplicatePreview(null);
          }}
          onPreview={(field, value) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_FILL",
              mapping,
              field,
              value,
            })
          }
          onValueMapPreview={(field, from, to) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_VALUE_MAP",
              mapping,
              field,
              from,
              to,
            })
          }
          onTrimPreview={(field) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_TRIM",
              mapping,
              field,
            })
          }
          onDatePreview={(format) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_DATE",
              mapping,
              format,
            })
          }
          onApply={() => {
            if (preview)
              send({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "COMMIT_REPAIR",
                discardRedo,
                previewId: preview.id,
              });
          }}
        />
      )}
      {source && mapping && validation && (
        <DuplicateReview
          key={`duplicates:${source.identity.sessionId}:${source.identity.revision}`}
          headers={source.headers}
          busy={busy || (redoCount > 0 && !discardRedo)}
          stepCount={stepCount}
          result={duplicates}
          preview={duplicatePreview?.result ?? null}
          onPage={(page) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "GET_DUPLICATES",
              mapping,
              page,
            })
          }
          onPreview={(retainedRowId) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_DUPLICATE",
              mapping,
              retainedRowId,
            })
          }
          onApply={() => {
            if (duplicatePreview)
              send({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "COMMIT_REPAIR",
                discardRedo,
                previewId: duplicatePreview.id,
              });
          }}
        />
      )}
      {source && mapping && validation && (
        <ExportReview
          key={`export:${source.identity.sessionId}:${source.identity.revision}`}
          busy={busy}
          rejected={validation.rejected}
          revision={source.identity.revision}
          result={exportResult}
          onChange={() => setExportResult(null)}
          onPrepare={(options) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "EXPORT",
              mapping,
              options,
            })
          }
        />
      )}
      {source && mapping && validation && (
        <RecipeReview
          discardBlocked={redoCount > 0 && !discardRedo}
          key={`recipe:${source.identity.sessionId}:${source.identity.revision}:${JSON.stringify(mapping)}`}
          busy={busy}
          headers={source.headers}
          mapping={mapping}
          stepCount={stepCount}
          file={recipeFile}
          preview={recipePreview}
          onChange={() => {
            setRecipePreview(null);
            setRecipeFile(null);
          }}
          onDownload={() =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "DOWNLOAD_RECIPE",
              mapping,
            })
          }
          onPreview={(text) =>
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREVIEW_RECIPE",
              text,
            })
          }
          onApply={() => {
            if (recipePreview) {
              send({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "COMMIT_REPAIR",
                discardRedo,
                previewId: recipePreview.requestId,
              });
              commitFocus.current = "recipe-heading";
            }
          }}
        />
      )}
      <SavedSessionPanel
        busy={busy}
        canPrepare={!!source && (!!customSession || !!mapping)}
        snapshot={sessionSnapshot}
        onBusy={setStoring}
        onPrepare={() => {
          if (source)
            send({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "PREPARE_SESSION",
              mapping: mapping ?? {
                asset_id: null,
                label: null,
                category: null,
                location: null,
                inspection_date: null,
                quantity: null,
              },
            });
        }}
        onRestore={(snapshot) =>
          send({
            ...(source?.identity ?? {
              sessionId: crypto.randomUUID(),
              revision: 0,
            }),
            requestId: crypto.randomUUID(),
            type: "RESTORE_SESSION",
            snapshot,
            replaceCurrent: true,
          })
        }
      />
      <DiagnosticDownload key={diagnosticCode} code={diagnosticCode} />
      <footer>
        In development · Local processing, explicit choices, unchanged
        originals. Revision {__BUILD_REVISION__}.
      </footer>
    </main>
  );
}
