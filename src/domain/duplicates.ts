import type { Source, SourceRow } from "./csv";

export type DuplicatePage = {
  page: number;
  groups: number;
  total: number;
  rows: SourceRow[];
};

// Share exact-string uniqueness with validation; empty IDs remain required issues.
export async function countIdentifiers(
  source: Source,
  column: number,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow,
): Promise<Map<string, number> | null> {
  const counts = new Map<string, number>();
  for (let index = 0; index < source.rows.length; index++) {
    if (index % 500 === 0) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      if (cancelled()) return null;
    }
    const value = viewRow(source.rows[index]!).cells[column];
    if (value !== undefined && value.trim() !== "")
      counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

export async function duplicatePage(
  source: Source,
  column: number,
  page: number,
  cancelled: () => boolean,
  viewRow: (row: SourceRow) => SourceRow = (row) => row,
): Promise<DuplicatePage | null> {
  if (
    !Number.isInteger(column) ||
    column < 0 ||
    column >= source.headers.length
  )
    throw new Error("Choose a source identifier column.");
  if (!Number.isInteger(page) || page < 0 || page > 1999)
    throw new Error("Choose a duplicate page from 0 to 1999.");
  const counts = await countIdentifiers(source, column, cancelled, viewRow);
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
    const row = viewRow(source.rows[index]!);
    const value = row.cells[column];
    if (value === undefined || (counts.get(value) ?? 0) < 2) continue;
    if (member >= page * 50 && result.rows.length < 50) result.rows.push(row);
    member++;
  }
  return result;
}
