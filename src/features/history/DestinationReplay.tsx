import type { Identity, Reply, Request } from "../../worker/protocol";
import type { IssuePage } from "../../domain/issues";
import { RecipeReview } from "./RecipeReview";
import { RecipeHistory } from "./RecipeHistory";
import { IssueReview } from "../review/IssueReview";
import { ExportReview } from "../export/ExportReview";
import styles from "../../app/workbench.module.css";

type Props = {
  source: { identity: Identity; headers: string[] };
  busy: boolean;
  customSession: Extract<
    Reply,
    { type: "destination_recipe_committed" }
  > | null;
  customPreview: Extract<Reply, { type: "destination_recipe_preview" }> | null;
  customIssues: IssuePage<string> | null;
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
  customExport,
  stepCount,
  recipeFile,
  onSend,
  onChange,
  onIssuesChange,
  onExportChange,
  onFocus,
}: Props) {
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
        preview={customPreview}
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
