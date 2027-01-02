import type { Source, SourceRow } from "./csv";
import { INVENTORY_FIELDS, type Mapping } from "./inventory";
import type { DestinationRecipe, Recipe } from "./recipe";
import type { DestinationSchema } from "./destination-schema";
import type { DestinationField } from "./destination-schema";
import type { DestinationMapping } from "./schema-mapping";
import { validateDestination } from "./schema-validation";

export type ExportOptions = {
  mode: "spreadsheet" | "raw";
  allowPartial: boolean;
};
export type ExportReceipt = {
  version: 1;
  total: number;
  accepted: number;
  rejected: number;
  excluded: number;
  issueCount: number;
  mode: ExportOptions["mode"];
  escapedCells: number;
  safetyExamples: { before: string; after: string }[];
  bytes: number;
};
export type InventoryExport = {
  clean: Blob;
  rejected: Blob;
  receipt: ExportReceipt;
};
// Worker downloads carry the exact schema and replayable active recipe behind the CSVs.
export type ReviewedExport<Replay extends Recipe | DestinationRecipe = Recipe> =
  InventoryExport & {
    receipt: ExportReceipt & {
      snapshot: {
        version: 1;
        revision: number;
        exportedAt: string;
        destination: DestinationSchema;
        recipe: Replay;
      };
    };
  };
export const EXPORT_BYTE_LIMIT = 40 * 1024 * 1024;

// Quoting alone cannot prevent formulas. Include control/whitespace and locale variants.
export function formulaRisk(value: string): boolean {
  return (
    /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(value) ||
    /^[\s\u0000-\u001f]*[\t\r\n\u0000]/u.test(value)
  );
}

export function exportInventory(
  source: Source,
  mapping: Mapping,
  options: ExportOptions,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  excluded: ReadonlySet<string> = new Set(),
): Promise<InventoryExport | null> {
  return exportDestination(
    source,
    INVENTORY_FIELDS,
    mapping,
    options,
    cancelled,
    viewRow,
    new Map([...excluded].map((rowId) => [rowId, "asset_id"] as const)),
  );
}

export async function exportDestination<FieldId extends string>(
  source: Source,
  definitions: readonly (DestinationField & { id: FieldId })[],
  mapping: DestinationMapping,
  options: ExportOptions,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  exclusions: ReadonlyMap<string, FieldId> = new Map(),
): Promise<InventoryExport | null> {
  const receipt: ExportReceipt = {
    version: 1,
    total: 0,
    accepted: 0,
    rejected: 0,
    excluded: 0,
    issueCount: 0,
    mode: options.mode,
    escapedCells: 0,
    safetyExamples: [],
    bytes: 0,
  };
  const encoder = new TextEncoder();
  const serialize = (cells: string[]) => {
    const line =
      cells
        .map((value) => {
          let output = value;
          if (options.mode === "spreadsheet" && formulaRisk(value)) {
            output = "'" + value;
            receipt.escapedCells++;
            if (receipt.safetyExamples.length < 50)
              receipt.safetyExamples.push({ before: value, after: output });
          }
          return '"' + output.replaceAll('"', '""') + '"';
        })
        .join(",") + "\r\n";
    receipt.bytes += encoder.encode(line).length;
    if (receipt.bytes > EXPORT_BYTE_LIMIT)
      throw new Error(
        "Export exceeds 40 MiB. No partial download was created.",
      );
    return line;
  };
  const fields = definitions.map(({ id }) => id);
  const clean = [serialize(fields)];
  const rejected = [
    serialize([
      // Destination IDs start with a lowercase letter, so a leading underscore
      // distinguishes colliding metadata without changing accepted field names.
      ...["row_id", "source_line", "reason_codes", "original_cells_json"].map(
        (name) => (fields.some((id) => id === name) ? `_${name}` : name),
      ),
      ...fields,
    ]),
  ];
  const result = await validateDestination(
    source,
    definitions,
    mapping,
    cancelled,
    viewRow,
    (row, issues, index) => {
      const cells = fields.map((field) => {
        const column = mapping[field];
        return column == null ? "" : (row.cells[column] ?? "");
      });
      if (!issues.length) clean.push(serialize(cells));
      else
        rejected.push(
          serialize([
            row.rowId,
            String(row.sourceLine),
            issues.map(({ field, code }) => `${field}:${code}`).join(";"),
            JSON.stringify(source.rows[index]!.cells),
            ...cells,
          ]),
        );
    },
    exclusions,
  );
  if (!result || cancelled()) return null;
  if (result.rejected && !options.allowPartial)
    throw new Error(
      "Blocking issues remain. Explicitly choose accepted rows plus a rejected-row report, or repair them first.",
    );
  receipt.total = result.total;
  receipt.accepted = result.valid;
  receipt.rejected = result.rejected;
  receipt.issueCount = result.issueCount;
  receipt.excluded = result.excluded;
  const type = "text/csv;charset=utf-8";
  return {
    clean: new Blob(clean, { type }),
    rejected: new Blob(rejected, { type }),
    receipt,
  };
}
