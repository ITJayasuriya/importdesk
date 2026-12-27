import type { DuplicatePage, DuplicatePreview } from "../domain/duplicates";
import type { ReviewedExport } from "../domain/export";
import type { RepairPreview } from "../domain/repair";
import type { InventoryResult } from "../domain/validation";
import type { z } from "zod";
import type { SourceRow } from "../domain/csv";
import type { requestSchema } from "./request-schema";
export type Request = z.infer<typeof requestSchema>;
export type Identity = Pick<Request, "requestId" | "sessionId" | "revision">;
export type Reply = Identity &
  (
    | {
        type: "destination_recipe_inspected" | "destination_schema_inspected";
        destination: import("../domain/destination-schema").DestinationSchema;
        mapping: import("../domain/recipe").DestinationRecipe["mapping"];
        stepCount: number;
        issues: import("../domain/issues").IssuePage<string>;
      }
    | {
        type: "destination_recipe_preview";
        origin:
          | "PREVIEW_DESTINATION_SCHEMA"
          | "PREVIEW_DESTINATION_RECIPE"
          | "PREVIEW_DESTINATION_STEP"
          | "PREVIEW_DESTINATION_DUPLICATE";
        duplicate?: DuplicatePreview;
        destination: import("../domain/destination-schema").DestinationSchema;
        mapping: import("../domain/recipe").DestinationRecipe["mapping"];
        result: import("../domain/schema-validation").DestinationResult;
        stepCount: number;
        examples: {
          original: SourceRow;
          repaired: SourceRow;
          excluded: boolean;
        }[];
      }
    | {
        type: "destination_recipe_committed";
        destination: import("../domain/destination-schema").DestinationSchema;
        mapping: import("../domain/recipe").DestinationRecipe["mapping"];
        newRevision: number;
        result: import("../domain/schema-validation").DestinationResult;
        stepCount: number;
        redoCount: number;
      }
    | {
        type: "session_prepared";
        snapshot: import("../storage/session-snapshot").SessionSnapshot;
      }
    | {
        type: "session_restored";
        snapshotName: string;
        headers: string[];
        total: number;
        rows: SourceRow[];
        destination: import("../domain/destination-schema").DestinationSchema;
        mapping: import("../domain/recipe").DestinationRecipe["mapping"];
        newRevision: number;
        stepCount: number;
        redoCount: number;
        result: import("../domain/schema-validation").DestinationResult;
      }
    | { type: "progress"; rows: number }
    | { type: "imported"; total: number; headers: string[]; rows: SourceRow[] }
    | { type: "page"; page: number; rows: SourceRow[] }
    | { type: "validated"; result: InventoryResult }
    | { type: "issues"; result: import("../domain/issues").IssuePage }
    | { type: "duplicates"; result: DuplicatePage }
    | { type: "destination_duplicates"; result: DuplicatePage }
    | { type: "duplicate_preview"; preview: DuplicatePreview }
    | { type: "repair_preview"; preview: RepairPreview }
    | {
        type: "repair_committed";
        newRevision: number;
        result: InventoryResult;
        stepCount: number;
        redoCount: number;
      }
    | { type: "recipe_downloaded"; file: Blob }
    | {
        type: "recipe_preview";
        mapping: import("../domain/recipe").Recipe["mapping"];
        canCommit: boolean;
        stepCount: number;
        result: InventoryResult;
        examples: {
          original: SourceRow;
          repaired: SourceRow;
          excluded: boolean;
        }[];
      }
    | { type: "exported"; result: ReviewedExport }
    | {
        type: "destination_exported";
        result: ReviewedExport<import("../domain/recipe").DestinationRecipe>;
      }
    | { type: "destination_recipe_downloaded"; file: Blob }
    | {
        type: "destination_issues";
        result: import("../domain/issues").IssuePage<string>;
      }
    | { type: "cancelled" }
    | {
        type: "error";
        message: string;
        code: import("../domain/diagnostics").DiagnosticErrorCode;
      }
  );
export function matchesReply(reply: Identity, active: Identity): boolean {
  return (
    reply.requestId === active.requestId &&
    reply.sessionId === active.sessionId &&
    reply.revision === active.revision
  );
}
