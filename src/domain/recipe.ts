import { z } from "zod";
import { LIMITS, type Source } from "./csv";
import { selectDuplicate } from "./duplicates";
import { INVENTORY_FIELDS, mappingProblems } from "./inventory";
import { excludedRowIds, repairedRow, type RepairStep } from "./repair";

export const RECIPE_BYTES = 4 * 1024 * 1024;
const column = z
  .number()
  .int()
  .min(0)
  .max(LIMITS.columns - 1);
const rowId = z.string().regex(/^row:[1-9]\d{0,5}$/);
export const cellValue = z
  .string()
  .max(LIMITS.cellBytes)
  .refine(
    (value) => new TextEncoder().encode(value).length <= LIMITS.cellBytes,
    "Value exceeds 64 KiB UTF-8.",
  );
const stepSchema = z.union([
  z.object({ operation: z.literal("trim"), column }).strict(),
  z
    .object({
      operation: z.literal("map-value"),
      column,
      from: cellValue,
      to: cellValue,
    })
    .strict(),
  z
    .object({
      operation: z.literal("set-cell"),
      column,
      rowId,
      value: cellValue,
    })
    .strict(),
  z.object({ column, value: z.string().min(1).max(LIMITS.cellBytes) }).strict(),
  z.object({ column, format: z.enum(["DD/MM/YYYY", "MM/DD/YYYY"]) }).strict(),
  z
    .object({
      column,
      retainedRowId: rowId,
      excludedRowIds: z
        .array(rowId)
        .min(1)
        .max(LIMITS.rows - 1),
    })
    .strict(),
]);
export const recipeSchema = z
  .object({
    version: z.literal(1),
    schema: z.literal("inventory-v1"),
    source: z
      .object({
        headers: z.array(z.string().max(LIMITS.cellBytes)).max(LIMITS.columns),
        digest: z.string().regex(/^[a-f0-9]{64}$/),
      })
      .strict(),
    mapping: z
      .object({
        asset_id: column,
        label: column,
        category: column,
        location: column,
        inspection_date: column,
        quantity: column,
      })
      .strict(),
    steps: z.array(stepSchema).max(100),
  })
  .strict();
export type Recipe = z.infer<typeof recipeSchema>;

// Bind positional row selections to every original cell, header, ID and source line.
export async function sourceDigest(source: Source): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(source));
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

export function readRecipe(text: string): Recipe {
  if (new TextEncoder().encode(text).length > RECIPE_BYTES)
    throw new Error("Recipe exceeds 4 MiB.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Recipe must be valid JSON.");
  }
  const result = recipeSchema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    throw new Error(
      `Recipe ${issue.path.join(".") || "root"}: ${issue.message}`,
    );
  }
  return result.data;
}

// Validate the whole ordered recipe before a caller replaces any active steps.
export async function replayRecipe(
  recipe: Recipe,
  source: Source,
  cancelled: () => boolean,
): Promise<RepairStep[] | null> {
  if (cancelled()) return null;
  if (JSON.stringify(recipe.source.headers) !== JSON.stringify(source.headers))
    throw new Error(
      "Recipe source headers differ. Confirm a new mapping instead.",
    );
  const problems = mappingProblems(recipe.mapping, source.headers);
  if (problems.length) throw new Error(problems.join(" "));
  if (
    recipe.steps.some(
      (step) =>
        "excludedRowIds" in step ||
        ("operation" in step && step.operation === "set-cell"),
    )
  ) {
    const digest = await sourceDigest(source);
    if (cancelled()) return null;
    if (digest !== recipe.source.digest)
      throw new Error(
        "Row selections require the identical original source. Review selected rows on this file instead.",
      );
  }
  const steps: RepairStep[] = [];
  const encoder = new TextEncoder();
  const sourceRowIds = new Set(source.rows.map((row) => row.rowId));
  for (const [index, step] of recipe.steps.entries()) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
    if (cancelled()) return null;
    const fail = (message: string): never => {
      throw new Error(`Recipe steps.${index}: ${message}`);
    };
    if ("excludedRowIds" in step) {
      if (step.column !== recipe.mapping.asset_id)
        fail("duplicate column must map Asset ID.");
      const choice = await selectDuplicate(
        source,
        step.column,
        step.retainedRowId,
        cancelled,
        (row) => repairedRow(row, steps),
        excludedRowIds(steps),
      );
      if (!choice || cancelled()) return null;
      if (
        JSON.stringify(choice.step.excludedRowIds) !==
        JSON.stringify(step.excludedRowIds)
      )
        fail("excluded rows do not match the explicit retained member.");
    } else if ("operation" in step) {
      if (
        !INVENTORY_FIELDS.some(({ id }) => recipe.mapping[id] === step.column)
      )
        fail("transform column is not mapped.");
      if (step.operation === "set-cell" && !sourceRowIds.has(step.rowId))
        fail("selected row does not exist in the original source.");
    } else if ("format" in step) {
      if (step.column !== recipe.mapping.inspection_date)
        fail("date column must map Inspection date.");
    } else {
      if (
        !INVENTORY_FIELDS.some(({ id }) => recipe.mapping[id] === step.column)
      )
        fail("fill column is not mapped.");
      if (
        !step.value.trim() ||
        encoder.encode(step.value).length > LIMITS.cellBytes
      )
        fail("fill value must be non-empty and at most 64 KiB UTF-8.");
    }
    steps.push(step);
  }
  return steps;
}
