import type { DestinationField } from "./destination-schema";

// Calendar arithmetic avoids timezone conversion and Date's rollover/year quirks.
export function dateIssue(
  value: string,
): "DATE_FORMAT" | "DATE_INVALID" | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return "DATE_FORMAT";
  const [year, month, day] = value.split("-").map(Number) as [
    number,
    number,
    number,
  ];
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return year >= 1 &&
    month >= 1 &&
    month <= 12 &&
    day >= 1 &&
    day <= days[month - 1]!
    ? null
    : "DATE_INVALID";
}

export type ScalarIssueCode =
  | "REQUIRED_MISSING"
  | "REQUIRED_EMPTY"
  | "INTEGER_FORMAT"
  | "DECIMAL_FORMAT"
  | "DATE_FORMAT"
  | "DATE_INVALID"
  | "ENUM_VALUE";

// Missing optional cells are absent, not coerced to a default or an enum value.
export function scalarIssue(
  field: Extract<DestinationField, { type: "string" | "integer" | "date" }>,
  value: string | undefined,
): Exclude<ScalarIssueCode, "DECIMAL_FORMAT" | "ENUM_VALUE"> | null;
export function scalarIssue(
  field: DestinationField,
  value: string | undefined,
): ScalarIssueCode | null;
export function scalarIssue(
  field: DestinationField,
  value: string | undefined,
): ScalarIssueCode | null {
  if (value === undefined || value.trim() === "")
    return !field.required
      ? null
      : value === undefined
        ? "REQUIRED_MISSING"
        : "REQUIRED_EMPTY";
  switch (field.type) {
    case "string":
      return null;
    case "integer":
      return /^-?(0|[1-9]\d*)$/.test(value) ? null : "INTEGER_FORMAT";
    case "decimal":
      return /^-?(0|[1-9]\d*)(\.\d+)?$/.test(value) ? null : "DECIMAL_FORMAT";
    case "date":
      return dateIssue(value);
    case "enum":
      return field.values.includes(value) ? null : "ENUM_VALUE";
  }
}
