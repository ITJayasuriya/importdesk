import type { Source, SourceRow } from "./csv";
import {
  type Mapping,
  type InventoryField,
  INVENTORY_FIELDS,
} from "./inventory";
import {
  validateDestination,
  type DestinationIssue,
  type DestinationResult,
} from "./schema-validation";

export type InventoryIssue = DestinationIssue<InventoryField>;
export type InventoryResult = DestinationResult<InventoryField>;

// The stock workflow uses the same validator as imported destination schemas.
export function validateInventory(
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
  return validateDestination(
    source,
    INVENTORY_FIELDS,
    mapping,
    cancelled,
    viewRow,
    visit,
    new Map([...excluded].map((rowId) => [rowId, "asset_id"] as const)),
  );
}
