import { expect, it } from "vitest";
import { diagnosticReport } from "./diagnostics";

it("reports only declared versions, bounds, capabilities and stable error codes", () => {
  const input = {
    buildRevision: "1234567abcdef",
    errorCode: "CSV" as const,
    filename: "private-file.csv",
    error: new Error("private-value"),
    source: {
      headers: ["private-header"],
      rows: [{ cells: ["private-cell"] }],
    },
    capabilities: {
      worker: true,
      indexedDB: true,
      webLocks: false,
      secureContext: true,
      userAgent: "private-agent",
    },
  };
  const report = diagnosticReport(input);
  expect(Object.keys(report)).toEqual([
    "version",
    "application",
    "buildRevision",
    "formats",
    "limits",
    "capabilities",
    "errorCode",
  ]);
  expect(report).toEqual({
    version: 1,
    application: "ImportDesk",
    buildRevision: input.buildRevision,
    formats: { destinationSchema: 1, recipes: [1, 2], savedSession: 1 },
    limits: {
      csvBytes: 20971520,
      rows: 100000,
      columns: 50,
      cellBytes: 65536,
      schemaBytes: 262144,
      recipeBytes: 4194304,
      recipeSteps: 100,
      pageRows: 50,
    },
    capabilities: {
      worker: true,
      indexedDB: true,
      webLocks: false,
      secureContext: true,
    },
    errorCode: "CSV",
  });
  expect(JSON.stringify(report)).not.toContain("private-");
  expect(
    diagnosticReport({ ...input, buildRevision: "private-file.csv" })
      .buildRevision,
  ).toBe("unknown");
  // Guard even malformed runtime inputs without copying an arbitrary code string.
  const malformed = JSON.parse(
    JSON.stringify({
      ...input,
      errorCode: "private-error",
      capabilities: { worker: "private-path" },
    }),
  );
  expect(diagnosticReport(malformed)).toMatchObject({
    errorCode: "REQUEST",
    capabilities: {
      worker: false,
      indexedDB: false,
      webLocks: false,
      secureContext: false,
    },
  });
});
