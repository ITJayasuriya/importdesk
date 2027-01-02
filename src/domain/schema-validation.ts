import { sourceColumnNames, type Source, type SourceRow } from "./csv";
import type { DestinationField } from "./destination-schema";
import { countUniqueColumns } from "./duplicates";
import { scalarIssue, type ScalarIssueCode } from "./scalar-validation";
import {
  destinationMappingProblems,
  type DestinationMapping,
} from "./schema-mapping";

export type DestinationIssue<FieldId extends string = string> = {
  rowId: string;
  sourceLine: number;
  field: FieldId;
  code: ScalarIssueCode | "DUPLICATE_ID" | "DUPLICATE_EXCLUDED";
  rawValue: string | null;
};
export type DestinationResult<FieldId extends string = string> = {
  total: number;
  valid: number;
  rejected: number;
  issueCount: number;
  excluded: number;
  byField: Record<FieldId, number>;
  examples: DestinationIssue<FieldId>[];
};

// Caller validates the schema at the JSON boundary. No original cells are mutated.
export async function validateDestination<FieldId extends string>(
  source: Source,
  fields: readonly (DestinationField & { id: FieldId })[],
  mapping: DestinationMapping,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  visit?: (
    row: SourceRow,
    issues: readonly DestinationIssue<FieldId>[],
    index: number,
  ) => void,
  exclusions: ReadonlyMap<string, FieldId> = new Map(),
): Promise<DestinationResult<FieldId> | null> {
  const problems = destinationMappingProblems(
    fields,
    mapping,
    sourceColumnNames(source),
  );
  if (problems.length) throw new Error(problems.join(" "));
  const excludedFields = new Set(exclusions.values());
  if (
    [...excludedFields].some(
      (field) =>
        !fields.some(
          ({ id, unique }) => id === field && unique && mapping[id] != null,
        ),
    )
  )
    throw new Error("Exclusions require a mapped unique destination field.");
  const excluded = new Set(exclusions.keys());
  const columns = fields.flatMap(({ id, unique }) =>
    unique && mapping[id] != null ? [mapping[id]!] : [],
  );
  const counts = await countUniqueColumns(
    source,
    columns,
    cancelled,
    viewRow,
    excluded,
  );
  if (!counts) return null;
  const result: DestinationResult<FieldId> = {
    total: source.rows.length,
    valid: 0,
    rejected: 0,
    excluded: 0,
    issueCount: 0,
    byField: Object.fromEntries(fields.map(({ id }) => [id, 0])) as Record<
      FieldId,
      number
    >,
    examples: [],
  };
  for (let index = 0; index < source.rows.length; index++) {
    if (index % 1000 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return null;
    }
    const row = viewRow(source.rows[index]!);
    const issues: DestinationIssue<FieldId>[] = [];
    const excludedField = exclusions.get(row.rowId);
    if (excludedField !== undefined) {
      result.excluded++;
      issues.push({
        rowId: row.rowId,
        sourceLine: row.sourceLine,
        field: excludedField,
        code: "DUPLICATE_EXCLUDED",
        rawValue: row.cells[mapping[excludedField]!] ?? null,
      });
    } else {
      for (const definition of fields) {
        const column = mapping[definition.id];
        const value = column == null ? undefined : row.cells[column];
        const code =
          scalarIssue(definition, value) ??
          (definition.unique &&
          column != null &&
          value !== undefined &&
          (counts.get(column)?.get(value) ?? 0) > 1
            ? "DUPLICATE_ID"
            : null);
        if (code)
          issues.push({
            rowId: row.rowId,
            sourceLine: row.sourceLine,
            field: definition.id,
            code,
            rawValue: value ?? null,
          });
      }
    }
    visit?.(row, issues, index);
    if (issues.length) result.rejected++;
    else result.valid++;
    result.issueCount += issues.length;
    for (const issue of issues) {
      result.byField[issue.field]++;
      if (result.examples.length < 50) result.examples.push(issue);
    }
  }
  return cancelled() ? null : result;
}
