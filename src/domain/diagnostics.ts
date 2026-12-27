import { LIMITS, type ImportError } from "./csv";
import { SCHEMA_BYTES } from "./destination-schema";
import { RECIPE_BYTES } from "./recipe";

const ERROR_CODES = [
  "NONE",
  "LIMIT",
  "UTF8",
  "CSV",
  "EMPTY",
  "CANCELLED",
  "REQUEST",
  "WORKER",
] as const;
export type DiagnosticErrorCode =
  ImportError["code"] | "NONE" | "REQUEST" | "WORKER";

type DiagnosticInput = {
  buildRevision: string;
  errorCode: DiagnosticErrorCode;
  capabilities: {
    worker: boolean;
    indexedDB: boolean;
    webLocks: boolean;
    secureContext: boolean;
  };
};

// Project only declared metadata; never spread application state or an Error into a report.
export function diagnosticReport(input: DiagnosticInput) {
  return {
    version: 1,
    application: "ImportDesk",
    buildRevision: /^[a-f0-9]{7,40}$/.test(input.buildRevision)
      ? input.buildRevision
      : "unknown",
    formats: { destinationSchema: 1, recipes: [1, 2], savedSession: 1 },
    limits: {
      csvBytes: LIMITS.bytes,
      rows: LIMITS.rows,
      columns: LIMITS.columns,
      cellBytes: LIMITS.cellBytes,
      schemaBytes: SCHEMA_BYTES,
      recipeBytes: RECIPE_BYTES,
      recipeSteps: 100,
      pageRows: 50,
    },
    capabilities: {
      worker: input.capabilities.worker === true,
      indexedDB: input.capabilities.indexedDB === true,
      webLocks: input.capabilities.webLocks === true,
      secureContext: input.capabilities.secureContext === true,
    },
    errorCode: ERROR_CODES.includes(input.errorCode)
      ? input.errorCode
      : "REQUEST",
  };
}
