import { z } from "zod";
import { ImportError, LIMITS, sourceColumnNames, type Source } from "./csv";
import { selectDuplicate } from "./duplicates";
import { INVENTORY_SCHEMA } from "./inventory";
import { SCHEMA_BYTES, destinationSchema } from "./destination-schema";
import { destinationMappingProblems } from "./schema-mapping";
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
export const stepSchema = z.union([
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
const recipeSource = z
  .object({
    headers: z.array(z.string().max(LIMITS.cellBytes)).max(LIMITS.columns),
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export const recipeSchema = z
  .object({
    version: z.literal(1),
    schema: z.literal("inventory-v1"),
    source: recipeSource,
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

// V2 embeds exact destination rules; V1 remains the inventory interchange format.
export const destinationRecipeSchema = z
  .object({
    version: z.literal(2),
    destination: destinationSchema.refine(
      (value) =>
        new TextEncoder().encode(JSON.stringify(value)).length <= SCHEMA_BYTES,
      "Schema exceeds 256 KiB UTF-8.",
    ),
    source: recipeSource,
    mapping: z.record(z.string(), column.nullable()),
    steps: z.array(stepSchema).max(100),
  })
  .strict()
  .superRefine((recipe, context) => {
    const ids = new Set(recipe.destination.fields.map(({ id }) => id));
    for (const id of Object.keys(recipe.mapping)) {
      if (!ids.has(id))
        context.addIssue({
          code: "custom",
          path: ["mapping", id],
          message: "Unknown destination field.",
        });
    }
    for (const id of ids) {
      if (!Object.hasOwn(recipe.mapping, id))
        context.addIssue({
          code: "custom",
          path: ["mapping", id],
          message: "Declare a column or null for every destination field.",
        });
    }
  });
export type DestinationRecipe = z.infer<typeof destinationRecipeSchema>;

// Bind positional row selections to every original cell, header, ID and source line.
export async function sourceDigest(
  source: Source,
  cancelled: () => boolean = () => false,
): Promise<string> {
  const checkCancelled = () => {
    if (cancelled())
      throw new ImportError("CANCELLED", "Source preparation cancelled.");
  };
  checkCancelled();
  // Preserve existing parsed-Source JSON bytes without one blocking full-data stringify.
  const encoder = new TextEncoder();
  const parts: BlobPart[] = [
    encoder.encode(`{"headers":${JSON.stringify(source.headers)},"rows":[`),
  ];
  for (let start = 0; start < source.rows.length; start += 1000) {
    checkCancelled();
    parts.push(
      encoder.encode(
        (start ? "," : "") +
          JSON.stringify(source.rows.slice(start, start + 1000)).slice(1, -1),
      ),
    );
    if (start + 1000 < source.rows.length)
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  parts.push(encoder.encode("]}"));
  const bytes = await new Blob(parts).arrayBuffer();
  checkCancelled();
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  checkCancelled();
  return Array.from(new Uint8Array(hash), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function readRecipeJson<T>(text: string, schema: z.ZodType<T>): T {
  if (new TextEncoder().encode(text).length > RECIPE_BYTES)
    throw new Error("Recipe exceeds 4 MiB.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Recipe must be valid JSON.");
  }
  const result = schema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    throw new Error(
      `Recipe ${issue.path.join(".") || "root"}: ${issue.message}`,
    );
  }
  return result.data;
}

export function readRecipe(text: string): Recipe {
  return readRecipeJson(text, recipeSchema);
}

export function readDestinationRecipe(text: string): DestinationRecipe {
  return readRecipeJson(text, destinationRecipeSchema);
}

// Preserve the original public format while sharing every replay invariant.
export function replayRecipe(
  recipe: Recipe,
  source: Source,
  cancelled: () => boolean,
): Promise<RepairStep[] | null> {
  return replayDestinationRecipe(
    {
      version: 2,
      destination: INVENTORY_SCHEMA,
      source: recipe.source,
      mapping: recipe.mapping,
      steps: recipe.steps,
    },
    source,
    cancelled,
  );
}

// Validate the whole ordered recipe before a caller replaces any active steps.
export async function replayDestinationRecipe(
  recipe: DestinationRecipe,
  source: Source,
  cancelled: () => boolean,
): Promise<RepairStep[] | null> {
  if (cancelled()) return null;
  if (JSON.stringify(recipe.source.headers) !== JSON.stringify(source.headers))
    throw new Error(
      "Recipe source headers differ. Confirm a new mapping instead.",
    );
  const { fields } = recipe.destination;
  const problems = destinationMappingProblems(
    fields,
    recipe.mapping,
    sourceColumnNames(source),
  );
  if (problems.length) throw new Error(problems.join(" "));
  if (
    recipe.steps.some(
      (step) =>
        "excludedRowIds" in step ||
        ("operation" in step && step.operation === "set-cell"),
    )
  ) {
    const digest = await sourceDigest(source, cancelled).catch(
      (error: unknown) => {
        if (error instanceof ImportError && error.code === "CANCELLED")
          return null;
        throw error;
      },
    );
    if (!digest || cancelled()) return null;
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
      if (
        !fields.some(
          ({ id, unique }) => unique && recipe.mapping[id] === step.column,
        )
      )
        fail("duplicate column must map a unique destination field.");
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
      if (!fields.some(({ id }) => recipe.mapping[id] === step.column))
        fail("transform column is not mapped.");
      if (step.operation === "set-cell" && !sourceRowIds.has(step.rowId))
        fail("selected row does not exist in the original source.");
    } else if ("format" in step) {
      if (
        !fields.some(
          ({ id, type }) =>
            type === "date" && recipe.mapping[id] === step.column,
        )
      )
        fail("date column must map a date destination field.");
    } else {
      if (!fields.some(({ id }) => recipe.mapping[id] === step.column))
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

// Replay verifies each duplicate selection before callers derive its reason field.
export function destinationExclusions(
  recipe: DestinationRecipe,
  steps: readonly RepairStep[],
): Map<string, string> {
  const exclusions = new Map<string, string>();
  for (const step of steps) {
    if (!("excludedRowIds" in step)) continue;
    const field = recipe.destination.fields.find(
      ({ id, unique }) => unique && recipe.mapping[id] === step.column,
    );
    if (!field)
      throw new Error(
        "Duplicate selection requires a mapped unique destination field.",
      );
    for (const rowId of step.excludedRowIds) exclusions.set(rowId, field.id);
  }
  return exclusions;
}
