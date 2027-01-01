import type { DuplicateSelection } from "./duplicates";
import { dateIssue } from "./scalar-validation";
import { LIMITS, sourceColumnNames, type Source, type SourceRow } from "./csv";
import {
  mappingProblems,
  type InventoryField,
  type Mapping,
} from "./inventory";

export type FillStep = { column: number; value: string };
export type DateFormat = "DD/MM/YYYY" | "MM/DD/YYYY";
export type RepairStep =
  | FillStep
  | { column: number; format: DateFormat }
  | { operation: "trim"; column: number }
  | { operation: "map-value"; column: number; from: string; to: string }
  | { operation: "set-cell"; column: number; rowId: string; value: string }
  | DuplicateSelection;

export function excludedRowIds(steps: readonly RepairStep[]): Set<string> {
  return new Set(
    steps.flatMap((step) =>
      "excludedRowIds" in step ? step.excludedRowIds : [],
    ),
  );
}

export function convertedDate(
  value: string,
  format: DateFormat,
): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return null;
  const [, first, second, year] = match;
  const iso =
    format === "DD/MM/YYYY"
      ? `${year}-${second}-${first}`
      : `${year}-${first}-${second}`;
  return dateIssue(iso) === null ? iso : null;
}

function replacement(
  before: string | undefined,
  step: RepairStep,
  rowId: string,
): string | null {
  if ("excludedRowIds" in step) return null;
  if ("operation" in step) {
    switch (step.operation) {
      case "trim":
        return before === undefined ? null : before.trim();
      case "map-value":
        return before === step.from ? step.to : null;
      case "set-cell":
        return rowId === step.rowId ? step.value : null;
    }
  }
  if ("format" in step) return convertedDate(before ?? "", step.format);
  return (before ?? "").trim() === "" ? step.value : null;
}
export type RepairPreview = {
  affected: number;
  examples: {
    rowId: string;
    sourceLine: number;
    before: string | null;
    after: string;
  }[];
};
export function repairedRow(
  row: SourceRow,
  steps: readonly RepairStep[],
): SourceRow {
  let cells = row.cells;
  for (const step of steps) {
    const after = replacement(cells[step.column], step, row.rowId);
    if (after === null || after === cells[step.column]) continue;
    if (cells === row.cells) cells = [...cells];
    // Sparse slots preserve absent intermediate fields in short source records.
    cells[step.column] = after;
  }
  return cells === row.cells ? row : { ...row, cells };
}
export function fillStep(
  source: Source,
  mapping: Mapping,
  field: InventoryField,
  value: string,
): FillStep {
  const problems = mappingProblems(mapping, sourceColumnNames(source));
  if (problems.length) throw new Error(problems.join(" "));
  if (!value.trim()) throw new Error("Choose a non-empty replacement value.");
  if (new TextEncoder().encode(value).length > LIMITS.cellBytes)
    throw new Error("Replacement exceeds 64 KiB per cell.");
  return { column: mapping[field]!, value };
}
export async function previewRepair(
  source: Source,
  steps: readonly RepairStep[],
  step: RepairStep,
  cancelled: () => boolean,
): Promise<RepairPreview | null> {
  const preview: RepairPreview = { affected: 0, examples: [] };
  for (let index = 0; index < source.rows.length; index++) {
    if (index % 500 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return null;
    }
    const row = repairedRow(source.rows[index]!, steps);
    const before = row.cells[step.column] ?? null;
    const after = replacement(before ?? undefined, step, row.rowId);
    if (after === null || after === before) continue;
    preview.affected++;
    if (preview.examples.length < 50)
      preview.examples.push({
        rowId: row.rowId,
        sourceLine: row.sourceLine,
        before,
        after,
      });
  }
  return preview;
}
