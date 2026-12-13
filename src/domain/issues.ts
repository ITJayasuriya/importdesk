import type { Source, SourceRow } from "./csv";
import {
  INVENTORY_FIELDS,
  type InventoryField,
  type Mapping,
} from "./inventory";
import type { DestinationField } from "./destination-schema";
import type { DestinationMapping } from "./schema-mapping";
import {
  validateDestination,
  type DestinationIssue,
} from "./schema-validation";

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
] as const satisfies readonly DestinationIssue["code"][];
export type IssueFilter<FieldId extends string = InventoryField> = {
  field: FieldId | null;
  code: DestinationIssue["code"] | null;
};
export type IssuePage<FieldId extends string = InventoryField> = {
  page: number;
  filter: IssueFilter<FieldId>;
  total: number;
  byCode: Record<DestinationIssue["code"], number>;
  issues: (DestinationIssue<FieldId> & { originalValue: string | null })[];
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
  return destinationIssuePage(
    source,
    INVENTORY_FIELDS,
    mapping,
    page,
    filter,
    cancelled,
    viewRow,
    new Map([...excluded].map((rowId) => [rowId, "asset_id"] as const)),
  );
}

export async function destinationIssuePage<FieldId extends string>(
  source: Source,
  fields: readonly (DestinationField & { id: FieldId })[],
  mapping: DestinationMapping,
  page: number,
  filter: IssueFilter<FieldId>,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  exclusions: ReadonlyMap<string, FieldId> = new Map(),
): Promise<IssuePage<FieldId> | null> {
  if (!Number.isInteger(page) || page < 0)
    throw new Error("Issue page must be a nonnegative integer.");
  if (filter.field !== null && !fields.some(({ id }) => id === filter.field))
    throw new Error("Issue filter must name a destination field.");
  const result: IssuePage<FieldId> = {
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
  const validation = await validateDestination(
    source,
    fields,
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
    exclusions,
  );
  return validation && !cancelled() ? result : null;
}
