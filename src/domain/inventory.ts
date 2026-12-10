export const INVENTORY_FIELDS = [
  {
    id: "asset_id",
    type: "string",
    required: true,
    unique: true,
    label: "Asset ID",
    requirement:
      "Required unique string · exact match; leading zeroes preserved",
  },
  {
    id: "label",
    type: "string",
    required: true,
    unique: false,
    label: "Label",
    requirement: "Required string",
  },
  {
    id: "category",
    type: "string",
    required: true,
    unique: false,
    label: "Category",
    requirement: "Required string",
  },
  {
    id: "location",
    type: "string",
    required: true,
    unique: false,
    label: "Location",
    requirement: "Required string",
  },
  {
    id: "inspection_date",
    type: "date",
    required: true,
    unique: false,
    label: "Inspection date",
    requirement: "Required date · YYYY-MM-DD; no format guessing",
  },
  {
    id: "quantity",
    type: "integer",
    required: true,
    unique: false,
    label: "Quantity",
    requirement: "Required integer · e.g. 0, 12 or -1; no spaces or decimals",
  },
] as const;
export type InventoryField = (typeof INVENTORY_FIELDS)[number]["id"];
export type Mapping = Record<InventoryField, number | null>;
const normalize = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[ _-]+/g, "_");

export function suggestMapping(headers: string[]): Mapping {
  return Object.fromEntries(
    INVENTORY_FIELDS.map(({ id }) => {
      const matches = headers.flatMap((header, index) =>
        normalize(header) === id ? [index] : [],
      );
      return [id, matches.length === 1 ? matches[0] : null];
    }),
  ) as Mapping;
}
export function mappingProblems(mapping: Mapping, headers: string[]): string[] {
  return INVENTORY_FIELDS.flatMap(({ id, label }) => {
    const index = mapping[id];
    if (index === null) return [`${label}: choose a source column.`];
    if (!Number.isInteger(index) || index < 0 || index >= headers.length)
      return [`${label}: source column is unavailable.`];
    if (Object.values(mapping).filter((value) => value === index).length > 1)
      return [`${label}: source column is mapped more than once.`];
    return [];
  });
}
export type RequiredIssue = {
  rowId: string;
  sourceLine: number;
  field: InventoryField;
  code: "REQUIRED_EMPTY" | "REQUIRED_MISSING";
  rawValue: string | null;
};
