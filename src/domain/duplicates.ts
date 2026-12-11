import type { Source, SourceRow } from "./csv";

export type DuplicatePage = {
  page: number;
  groups: number;
  total: number;
  rows: SourceRow[];
};

// Count all unique columns in one pass, evaluating repaired rows only once.
export async function countUniqueColumns(
  source: Source,
  columns: readonly number[],
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow,
  excluded: ReadonlySet<string> = new Set(),
): Promise<Map<number, Map<string, number>> | null> {
  const counts = new Map(
    columns.map((column) => [column, new Map<string, number>()]),
  );
  for (let index = 0; index < source.rows.length; index++) {
    if (index % 1000 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return null;
    }
    if (excluded.has(source.rows[index]!.rowId)) continue;
    const row = viewRow(source.rows[index]!);
    for (const [column, values] of counts) {
      const value = row.cells[column];
      if (value !== undefined && value.trim() !== "")
        values.set(value, (values.get(value) ?? 0) + 1);
    }
  }
  return cancelled() ? null : counts;
}

// Duplicate review and validation share exact-string counting and exclusions.
export async function countIdentifiers(
  source: Source,
  column: number,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow,
  excluded: ReadonlySet<string> = new Set(),
): Promise<Map<string, number> | null> {
  const counts = await countUniqueColumns(
    source,
    [column],
    cancelled,
    viewRow,
    excluded,
  );
  return counts?.get(column) ?? null;
}

export async function duplicatePage(
  source: Source,
  column: number,
  page: number,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  excluded: ReadonlySet<string> = new Set(),
): Promise<DuplicatePage | null> {
  if (
    !Number.isInteger(column) ||
    column < 0 ||
    column >= source.headers.length
  )
    throw new Error("Choose a source identifier column.");
  if (!Number.isInteger(page) || page < 0 || page > 1999)
    throw new Error("Choose a duplicate page from 0 to 1999.");
  const counts = await countIdentifiers(
    source,
    column,
    cancelled,
    viewRow,
    excluded,
  );
  if (!counts) return null;
  const result: DuplicatePage = { page, groups: 0, total: 0, rows: [] };
  for (const count of counts.values()) {
    if (count > 1) {
      result.groups++;
      result.total += count;
    }
  }
  let member = 0;
  for (let index = 0; index < source.rows.length; index++) {
    if (index % 500 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return null;
    }
    if (excluded.has(source.rows[index]!.rowId)) continue;
    const row = viewRow(source.rows[index]!);
    const value = row.cells[column];
    if (value === undefined || (counts.get(value) ?? 0) < 2) continue;
    if (member >= page * 50 && result.rows.length < 50) result.rows.push(row);
    member++;
  }
  return result;
}

export type DuplicateSelection = {
  column: number;
  retainedRowId: string;
  excludedRowIds: string[];
};
export type DuplicatePreview = {
  retained: SourceRow;
  affected: number;
  examples: SourceRow[];
};

// Capture stable IDs now: later repairs or mapping changes cannot widen this choice.
export async function selectDuplicate(
  source: Source,
  column: number,
  retainedRowId: string,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
  excluded: ReadonlySet<string> = new Set(),
): Promise<{ step: DuplicateSelection; preview: DuplicatePreview } | null> {
  if (
    !Number.isInteger(column) ||
    column < 0 ||
    column >= source.headers.length
  )
    throw new Error("Choose a source identifier column.");
  const original = source.rows.find((row) => row.rowId === retainedRowId);
  if (!original || excluded.has(retainedRowId))
    throw new Error("Choose an active duplicate member to retain.");
  const retained = viewRow(original);
  const key = retained.cells[column];
  if (key === undefined || !key.trim())
    throw new Error("A missing identifier cannot be resolved as a duplicate.");
  const step: DuplicateSelection = {
    column,
    retainedRowId,
    excludedRowIds: [],
  };
  const preview: DuplicatePreview = { retained, affected: 0, examples: [] };
  for (let index = 0; index < source.rows.length; index++) {
    if (index % 500 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return null;
    }
    const original = source.rows[index]!;
    if (original.rowId === retainedRowId || excluded.has(original.rowId))
      continue;
    const row = viewRow(original);
    if (row.cells[column] !== key) continue;
    step.excludedRowIds.push(row.rowId);
    preview.affected++;
    if (preview.examples.length < 50) preview.examples.push(row);
  }
  if (!preview.affected)
    throw new Error("This row has no unresolved duplicate members.");
  return { step, preview };
}
