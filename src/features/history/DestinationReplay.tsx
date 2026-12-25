import { DestinationDuplicates } from "../review/DestinationDuplicates";
import type { DuplicatePage } from "../../domain/duplicates";
import { useState } from "react";
import { DestinationStep } from "../review/DestinationStep";
import type { Identity, Reply, Request } from "../../worker/protocol";
import type { IssuePage } from "../../domain/issues";
import { RecipePreview } from "./RecipePreview";
import { RecipeReview } from "./RecipeReview";
import { RecipeHistory } from "./RecipeHistory";
import { IssueReview } from "../review/IssueReview";
import { ExportReview } from "../export/ExportReview";
import styles from "../../app/workbench.module.css";

type Props = {
  source: { identity: Identity; headers: string[]; total: number };
  busy: boolean;
  customSession: Extract<
    Reply,
    { type: "destination_recipe_committed" }
  > | null;
  customPreview: Extract<Reply, { type: "destination_recipe_preview" }> | null;
  customIssues: IssuePage<string> | null;
  customDuplicates: DuplicatePage | null;
  onDuplicatesChange: () => void;
  customExport:
    Extract<Reply, { type: "destination_exported" }>["result"] | null;
  stepCount: number;
  recipeFile: Blob | null;
  onSend: (request: Request) => void;
  onChange: () => void;
  onIssuesChange: () => void;
  onExportChange: () => void;
  onFocus: (id: string) => void;
};
export function DestinationReplay({
  source,
  busy,
  customSession,
  customPreview,
  customIssues,
  customDuplicates,
  onDuplicatesChange,
  customExport,
  stepCount,
  recipeFile,
  onSend,
  onChange,
  onIssuesChange,
  onExportChange,
  onFocus,
}: Props) {
  const [stepRequestId, setStepRequestId] = useState<string | null>(null);
  const stepPreview =
    customPreview?.requestId === stepRequestId ? customPreview : null;
  const context = customPreview ?? customSession;
  return (
    <>
      {context && (
        <section
          className={styles.panel}
          aria-label="Custom recipe destination rules"
        >
          <h2>
            Destination rules: <bdi>{context.destination.label}</bdi>
          </h2>
          <p>
            Previewed rules replace the active destination only after explicit
            recipe replacement. Re-import the original to return to the
            inventory workflow.
          </p>
          <ul>
            {context.destination.fields.map((field) => (
              <li key={field.id}>
                <bdi>{field.label}</bdi>: {field.type} ·{" "}
                {field.required ? "required" : "optional"}
                {field.unique ? " · unique" : ""}
                {field.type === "enum"
                  ? ` · allowed: ${field.values.map((value) => JSON.stringify(value)).join(", ")}`
                  : ""}
              </li>
            ))}
          </ul>
        </section>
      )}
      <RecipeReview
        custom
        idPrefix="custom-recipe"
        downloadBlocked={!customSession}
        key={`custom-recipe:${source.identity.sessionId}:${source.identity.revision}`}
        busy={busy}
        discardBlocked={false}
        headers={source.headers}
        fields={(customPreview ?? customSession)?.destination.fields ?? []}
        mapping={(customPreview ?? customSession)?.mapping ?? {}}
        stepCount={customSession?.stepCount ?? stepCount}
        file={customSession ? recipeFile : null}
        preview={stepPreview ? null : customPreview}
        onChange={onChange}
        onDownload={() =>
          onSend({
            ...source.identity,
            requestId: crypto.randomUUID(),
            type: "DOWNLOAD_DESTINATION_RECIPE",
          })
        }
        onPreview={(text) =>
          onSend({
            ...source.identity,
            requestId: crypto.randomUUID(),
            type: "PREVIEW_DESTINATION_RECIPE",
            text,
          })
        }
        onApply={() => {
          if (customPreview) {
            onSend({
              ...source.identity,
              requestId: crypto.randomUUID(),
              type: "COMMIT_DESTINATION_RECIPE",
              previewId: customPreview.requestId,
              replaceCurrent: true,
            });
            onFocus("custom-recipe-heading");
          }
        }}
      />
      {customSession && (
        <>
          <section
            className={`${styles.panel} ${styles.repairReview}`}
            aria-labelledby="custom-step-heading"
            key={`custom-step:${source.identity.sessionId}:${source.identity.revision}`}
          >
            <h2 id="custom-step-heading" tabIndex={-1}>
              Repair custom destination values
            </h2>
            <DestinationStep
              fields={customSession.destination.fields}
              mapping={customSession.mapping}
              totalRows={source.total}
              busy={busy}
              redoCount={customSession.redoCount}
              stepCount={customSession.stepCount}
              onChange={onChange}
              onPreview={(step, discardRedo) => {
                const requestId = crypto.randomUUID();
                setStepRequestId(requestId);
                onSend({
                  ...source.identity,
                  requestId,
                  type: "PREVIEW_DESTINATION_STEP",
                  step,
                  discardRedo,
                });
              }}
            />
            {stepPreview && !stepPreview.duplicate && (
              <RecipePreview
                append
                preview={stepPreview}
                fields={customSession.destination.fields}
                mapping={customSession.mapping}
                headers={source.headers}
                stepCount={customSession.stepCount}
                idPrefix="custom-step"
                busy={busy}
                blocked={false}
                onApply={() => {
                  onSend({
                    ...source.identity,
                    requestId: crypto.randomUUID(),
                    type: "COMMIT_DESTINATION_RECIPE",
                    previewId: stepPreview.requestId,
                    replaceCurrent: true,
                  });
                  onFocus("custom-step-heading");
                }}
              />
            )}
          </section>
          <DestinationDuplicates
            key={`custom-duplicates:${source.identity.sessionId}:${source.identity.revision}`}
            fields={customSession.destination.fields}
            mapping={customSession.mapping}
            headers={source.headers}
            busy={busy}
            stepCount={customSession.stepCount}
            redoCount={customSession.redoCount}
            result={customDuplicates}
            preview={stepPreview?.duplicate ?? null}
            onChange={onDuplicatesChange}
            onPage={(column, page) =>
              onSend({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "GET_DESTINATION_DUPLICATES",
                column,
                page,
              })
            }
            onPreview={(column, retainedRowId, discardRedo) => {
              const requestId = crypto.randomUUID();
              setStepRequestId(requestId);
              onSend({
                ...source.identity,
                requestId,
                type: "PREVIEW_DESTINATION_DUPLICATE",
                column,
                retainedRowId,
                discardRedo,
              });
            }}
            onApply={() => {
              if (!stepPreview?.duplicate) return;
              onSend({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "COMMIT_DESTINATION_RECIPE",
                previewId: stepPreview.requestId,
                replaceCurrent: true,
              });
              onFocus("custom-duplicates-heading");
            }}
          />
          <RecipeHistory
            allowBranch={false}
            busy={busy}
            stepCount={customSession.stepCount}
            redoCount={customSession.redoCount}
            discardRedo={false}
            onConsent={() => {}}
            onMove={(direction) => {
              onSend({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "MOVE_DESTINATION_HISTORY",
                direction,
              });
              onFocus("history-heading");
            }}
          />
          <IssueReview
            idPrefix="custom"
            fields={customSession.destination.fields}
            destinationLabel={customSession.destination.label}
            busy={busy}
            result={customIssues}
            onChange={onIssuesChange}
            onPage={(page, filter) =>
              onSend({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "GET_DESTINATION_ISSUES",
                page,
                filter,
              })
            }
          />
          <ExportReview
            key={`custom-export:${source.identity.revision}`}
            busy={busy}
            rejected={customSession.result.rejected}
            revision={source.identity.revision}
            result={customExport}
            onChange={onExportChange}
            onPrepare={(options) =>
              onSend({
                ...source.identity,
                requestId: crypto.randomUUID(),
                type: "EXPORT_DESTINATION",
                options,
              })
            }
          />
        </>
      )}
    </>
  );
}
