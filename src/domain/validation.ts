import { scalarIssue } from "./scalar-validation";
import { countIdentifiers } from "./duplicates";
import type { Source, SourceRow } from "./csv";
import {
  mappingProblems,
  type Mapping,
  type RequiredIssue,
  type InventoryField,
  INVENTORY_FIELDS,
} from "./inventory";

export type InventoryIssue = Omit<RequiredIssue, "code"> & {
  code:
    | RequiredIssue["code"]
    | "DATE_FORMAT"
    | "DATE_INVALID"
    | "INTEGER_FORMAT"
    | "DUPLICATE_ID"
    | "DUPLICATE_EXCLUDED";
};
export type InventoryResult = {
  total: number;
  valid: number;
  rejected: number;
  issueCount: number;
  excluded: number;
  byField: Record<InventoryField, number>;
  examples: InventoryIssue[];
};

// Two passes flag every duplicate member (including the first), without keeping
// a second dataset or an unbounded issue list. Identifiers compare exact strings.
export async function validateInventory(
  source: Source,
  mapping: Mapping,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  visit?: (
    row: SourceRow,
    issues: readonly InventoryIssue[],
    index: number,
  ) => void,
  excluded: ReadonlySet<string> = new Set(),
): Promise<InventoryResult | null> {
  const problems = mappingProblems(mapping, source.headers);
  if (problems.length) throw new Error(problems.join(" "));
  const counts = await countIdentifiers(
    source,
    mapping.asset_id!,
    cancelled,
    viewRow,
    excluded,
  );
  if (!counts) return null;
  const yieldCancelled = async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    return cancelled();
  };
  const result: InventoryResult = {
    total: source.rows.length,
    valid: 0,
    rejected: 0,
    issueCount: 0,
    excluded: 0,
    byField: {
      asset_id: 0,
      label: 0,
      category: 0,
      location: 0,
      inspection_date: 0,
      quantity: 0,
    },
    examples: [],
  };
  for (let index = 0; index < source.rows.length; index++) {
    if (index % 1000 === 0 && (await yieldCancelled())) return null;
    const row = viewRow(source.rows[index]!);
    const isExcluded = excluded.has(row.rowId);
    if (isExcluded) result.excluded++;
    const issues: InventoryIssue[] = isExcluded
      ? [
          {
            rowId: row.rowId,
            sourceLine: row.sourceLine,
            field: "asset_id",
            code: "DUPLICATE_EXCLUDED",
            rawValue: row.cells[mapping.asset_id!] ?? null,
          },
        ]
      : [];
    for (const definition of INVENTORY_FIELDS) {
      if (isExcluded) break;
      const field = definition.id;
      const value = row.cells[mapping[field]!];
      const scalar = scalarIssue(definition, value);
      const code =
        scalar ??
        (field === "asset_id" &&
        value !== undefined &&
        value.trim() !== "" &&
        counts.get(value)! > 1
          ? "DUPLICATE_ID"
          : null);
      if (code)
        issues.push({
          rowId: row.rowId,
          sourceLine: row.sourceLine,
          field,
          code,
          rawValue: value ?? null,
        });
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
  return result;
}
