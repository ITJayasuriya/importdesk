import type { Source, SourceRow } from "./csv";
import type { InventoryField, Mapping } from "./inventory";
import { validateInventory, type InventoryIssue } from "./validation";

export const ISSUE_CODES = [
  "REQUIRED_EMPTY",
  "REQUIRED_MISSING",
  "DATE_FORMAT",
  "DATE_INVALID",
  "INTEGER_FORMAT",
  "DECIMAL_FORMAT",
  "ENUM_VALUE",
  "DUPLICATE_ID",
  "DUPLICATE_EXCLUDED",
] as const satisfies readonly InventoryIssue["code"][];
export type IssueFilter = {
  field: InventoryField | null;
  code: InventoryIssue["code"] | null;
};
export type IssuePage = {
  page: number;
  filter: IssueFilter;
  total: number;
  byCode: Record<InventoryIssue["code"], number>;
  issues: (InventoryIssue & { originalValue: string | null })[];
};

// Keep only one page; the canonical validator owns every rule and exclusion.
export async function issuePage(
  source: Source,
  mapping: Mapping,
  page: number,
  filter: IssueFilter,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  excluded: ReadonlySet<string> = new Set(),
): Promise<IssuePage | null> {
  const result: IssuePage = {
    page,
    filter,
    total: 0,
    byCode: {
      REQUIRED_EMPTY: 0,
      REQUIRED_MISSING: 0,
      DATE_FORMAT: 0,
      DATE_INVALID: 0,
      INTEGER_FORMAT: 0,
      DECIMAL_FORMAT: 0,
      ENUM_VALUE: 0,
      DUPLICATE_ID: 0,
      DUPLICATE_EXCLUDED: 0,
    },
    issues: [],
  };
  const validation = await validateInventory(
    source,
    mapping,
    cancelled,
    viewRow,
    (_row, issues, index) => {
      for (const issue of issues) {
        result.byCode[issue.code]++;
        if (
          (filter.field !== null && issue.field !== filter.field) ||
          (filter.code !== null && issue.code !== filter.code)
        )
          continue;
        if (Math.floor(result.total / 50) === page)
          result.issues.push({
            ...issue,
            originalValue:
              source.rows[index]!.cells[mapping[issue.field]!] ?? null,
          });
        result.total++;
      }
    },
    excluded,
  );
  return validation && !cancelled() ? result : null;
}
