import type { DestinationSchema } from "./destination-schema";
import {
  destinationMappingProblems,
  suggestDestinationMapping,
} from "./schema-mapping";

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
export const INVENTORY_SCHEMA: DestinationSchema = {
  version: 1,
  id: "inventory-v1",
  label: "Inventory",
  fields: INVENTORY_FIELDS.map(({ id, label, type, required, unique }) => ({
    id,
    label,
    type,
    required,
    unique,
  })),
};
export type InventoryField = (typeof INVENTORY_FIELDS)[number]["id"];
export type Mapping = Record<InventoryField, number | null>;
export function suggestMapping(headers: string[]): Mapping {
  return suggestDestinationMapping(INVENTORY_FIELDS, headers) as Mapping;
}
export function mappingProblems(mapping: Mapping, headers: string[]): string[] {
  return destinationMappingProblems(INVENTORY_FIELDS, mapping, headers);
}
export type RequiredIssue = {
  rowId: string;
  sourceLine: number;
  field: InventoryField;
  code: "REQUIRED_EMPTY" | "REQUIRED_MISSING";
  rawValue: string | null;
};
