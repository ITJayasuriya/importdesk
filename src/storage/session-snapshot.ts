import { z } from "zod";
import { ImportError, LIMITS, parseCsv } from "../domain/csv";
import {
  RECIPE_BYTES,
  destinationRecipeSchema,
  replayDestinationRecipe,
  sourceDigest,
} from "../domain/recipe";

// Keep the original bytes plus full history (including redo), never derived rows.
export const snapshotSchema = z
  .object({
    version: z.literal(1),
    originalName: z.string().min(1).max(255),
    original: z.instanceof(Blob).refine((file) => file.size <= LIMITS.bytes),
    options: z
      .object({ delimiter: z.enum([",", ";", "\t"]), header: z.boolean() })
      .strict(),
    recipe: destinationRecipeSchema,
    cursor: z.number().int().min(0).max(100),
  })
  .strict();
export type SessionSnapshot = z.infer<typeof snapshotSchema>;

// Stored data is untrusted, even when this application originally wrote it.
export async function restoreSnapshot(
  input: unknown,
  cancelled: () => boolean = () => false,
) {
  if (cancelled()) return null;
  const result = snapshotSchema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    throw new Error(
      `Saved session ${issue.path.join(".") || "root"}: ${issue.message}`,
    );
  }
  const snapshot = result.data;
  if (snapshot.cursor > snapshot.recipe.steps.length)
    throw new Error("Saved session cursor exceeds its history.");
  if (
    new TextEncoder().encode(JSON.stringify(snapshot.recipe)).length >
    RECIPE_BYTES
  )
    throw new Error("Saved session recipe exceeds 4 MiB.");
  const source = await parseCsv(snapshot.original, snapshot.options, {
    cancelled,
    progress: () => {},
  }).catch((error: unknown) => {
    if (error instanceof ImportError && error.code === "CANCELLED") return null;
    throw error;
  });
  if (!source) return null;
  if (cancelled()) return null;
  const digest = await sourceDigest(source, cancelled).catch(
    (error: unknown) => {
      if (error instanceof ImportError && error.code === "CANCELLED")
        return null;
      throw error;
    },
  );
  if (!digest || cancelled()) return null;
  if (digest !== snapshot.recipe.source.digest)
    throw new Error("Saved session original does not match its recipe.");
  // Validate redo as well: a later redo must not reveal a corrupt step.
  const steps = await replayDestinationRecipe(
    snapshot.recipe,
    source,
    cancelled,
  );
  return steps && !cancelled() ? { snapshot, source } : null;
}

export async function validateSnapshot(
  input: unknown,
  cancelled: () => boolean = () => false,
): Promise<SessionSnapshot | null> {
  return (await restoreSnapshot(input, cancelled))?.snapshot ?? null;
}
