import type { DestinationField } from "./destination-schema";

export type DestinationMapping = Readonly<Record<string, number | null>>;
const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[ _-]+/g, "_");

export function suggestDestinationMapping(
  fields: readonly DestinationField[],
  headers: readonly string[],
): Record<string, number | null> {
  return Object.fromEntries(
    fields.map(({ id }) => {
      const matches = headers.flatMap((header, index) =>
        normalize(header) === id ? [index] : [],
      );
      return [id, matches.length === 1 ? matches[0]! : null];
    }),
  );
}

export function destinationMappingProblems(
  fields: readonly DestinationField[],
  mapping: DestinationMapping,
  headers: readonly string[],
): string[] {
  const uses = new Map<number, number>();
  for (const { id } of fields) {
    const column = mapping[id];
    if (typeof column === "number")
      uses.set(column, (uses.get(column) ?? 0) + 1);
  }
  return fields.flatMap(({ id, label, required }) => {
    const column = mapping[id];
    if (column === null || column === undefined)
      return required ? [`${label}: choose a source column.`] : [];
    if (!Number.isInteger(column) || column < 0 || column >= headers.length)
      return [`${label}: source column is unavailable.`];
    if (uses.get(column)! > 1)
      return [`${label}: source column is mapped more than once.`];
    return [];
  });
}
