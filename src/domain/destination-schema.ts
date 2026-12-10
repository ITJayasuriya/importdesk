import { z } from "zod";
import { LIMITS } from "./csv";

export const SCHEMA_BYTES = 256 * 1024;
const fieldBase = {
  id: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z][a-z0-9_]*$/),
  label: z
    .string()
    .min(1)
    .max(100)
    .refine((value) => !!value.trim(), "Label must not be blank."),
  required: z.boolean(),
  unique: z.boolean(),
};
const fieldSchema = z.discriminatedUnion("type", [
  z.object({ ...fieldBase, type: z.literal("string") }).strict(),
  z.object({ ...fieldBase, type: z.literal("integer") }).strict(),
  z.object({ ...fieldBase, type: z.literal("decimal") }).strict(),
  z.object({ ...fieldBase, type: z.literal("date") }).strict(),
  z
    .object({
      ...fieldBase,
      type: z.literal("enum"),
      values: z
        .array(
          z
            .string()
            .min(1)
            .max(1024)
            .refine((value) => !!value.trim(), "Enum value must not be blank."),
        )
        .min(1)
        .max(200)
        .refine(
          (values) => new Set(values).size === values.length,
          "Enum values must be distinct exact strings.",
        ),
    })
    .strict(),
]);
export const destinationSchema = z
  .object({
    version: z.literal(1),
    id: z
      .string()
      .min(1)
      .max(64)
      .regex(/^[a-z][a-z0-9_-]*$/),
    label: z
      .string()
      .min(1)
      .max(100)
      .refine((value) => !!value.trim(), "Label must not be blank."),
    fields: z.array(fieldSchema).min(1).max(LIMITS.columns),
  })
  .strict()
  .superRefine((schema, context) => {
    const ids = new Set<string>();
    schema.fields.forEach((field, index) => {
      if (ids.has(field.id))
        context.addIssue({
          code: "custom",
          path: ["fields", index, "id"],
          message: "Field IDs must be distinct.",
        });
      ids.add(field.id);
    });
  });
export type DestinationSchema = z.infer<typeof destinationSchema>;
export type DestinationField = DestinationSchema["fields"][number];

export function readDestinationSchema(text: string): DestinationSchema {
  if (new TextEncoder().encode(text).length > SCHEMA_BYTES)
    throw new Error("Schema exceeds 256 KiB UTF-8.");
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("Schema must be valid JSON.");
  }
  const result = destinationSchema.safeParse(value);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    throw new Error(
      `Schema ${issue.path.join(".") || "root"}: ${issue.message}`,
    );
  }
  return result.data;
}
