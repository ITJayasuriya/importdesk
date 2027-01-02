import { snapshotSchema } from "../storage/session-snapshot";
import { SCHEMA_BYTES } from "../domain/destination-schema";
import { ISSUE_CODES } from "../domain/issues";
import { z } from "zod";
import { cellValue, RECIPE_BYTES, stepSchema } from "../domain/recipe";
const identity = {
  requestId: z.string().min(1),
  sessionId: z.string().min(1),
  revision: z.number().int().nonnegative(),
};
export const requestIdentitySchema = z.object(identity);
const inventoryField = z.enum([
  "asset_id",
  "label",
  "category",
  "location",
  "inspection_date",
  "quantity",
]);
const column = z.number().int().min(0).max(49).nullable();
const mapping = z
  .object({
    asset_id: column,
    label: column,
    category: column,
    location: column,
    inspection_date: column,
    quantity: column,
  })
  .strict();
const exportOptions = z
  .object({ mode: z.enum(["spreadsheet", "raw"]), allowPartial: z.boolean() })
  .strict();
export const requestSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...identity,
      type: z.literal("GET_DESTINATION_DUPLICATES"),
      column: z.number().int().min(0).max(49),
      page: z.number().int().min(0).max(1999),
    })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("PREVIEW_DESTINATION_DUPLICATE"),
      column: z.number().int().min(0).max(49),
      retainedRowId: z.string().regex(/^row:[1-9][0-9]*$/),
      discardRedo: z.boolean(),
    })
    .strict(),

  z
    .object({
      ...identity,
      type: z.literal("PREVIEW_DESTINATION_STEP"),
      step: stepSchema,
      discardRedo: z.boolean(),
    })
    .strict(),
  z
    .object({ ...identity, type: z.literal("PREPARE_SESSION"), mapping })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("RESTORE_SESSION"),
      snapshot: snapshotSchema,
      replaceCurrent: z.boolean(),
    })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("EXPORT_DESTINATION"),
      options: exportOptions,
    })
    .strict(),
  z
    .object({ ...identity, type: z.literal("DOWNLOAD_DESTINATION_RECIPE") })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("GET_DESTINATION_ISSUES"),
      page: z.number().int().min(0).max(99999),
      filter: z
        .object({
          field: z.string().min(1).max(64).nullable(),
          code: z.enum(ISSUE_CODES).nullable(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("PREVIEW_DESTINATION_SCHEMA"),
      text: z.string().max(SCHEMA_BYTES),
      mapping: z.record(z.string().min(1).max(64), column),
    })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("PREVIEW_DESTINATION_RECIPE"),
      text: z.string().max(RECIPE_BYTES),
    })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("COMMIT_DESTINATION_RECIPE"),
      previewId: z.string().min(1),
      replaceCurrent: z.boolean(),
    })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("MOVE_DESTINATION_HISTORY"),
      direction: z.enum(["undo", "redo"]),
    })
    .strict(),

  z
    .object({
      ...identity,
      type: z.literal("INSPECT_DESTINATION_SCHEMA"),
      text: z.string().max(SCHEMA_BYTES),
      mapping: z.record(z.string().min(1).max(64), column),
      page: z.number().int().min(0).max(99999),
      filter: z
        .object({
          field: z.string().min(1).max(64).nullable(),
          code: z.enum(ISSUE_CODES).nullable(),
        })
        .strict(),
    })
    .strict(),
  z
    .object({
      ...identity,
      type: z.literal("INSPECT_DESTINATION_RECIPE"),
      text: z.string().max(RECIPE_BYTES),
      page: z.number().int().min(0).max(99999),
      filter: z
        .object({
          field: z.string().min(1).max(64).nullable(),
          code: z.enum(ISSUE_CODES).nullable(),
        })
        .strict(),
    })
    .strict(),
  z.object({
    ...identity,
    type: z.literal("IMPORT"),
    file: z.instanceof(Blob),
    options: z.object({
      delimiter: z.enum([",", ";", "\t"]),
      header: z.boolean(),
    }),
  }),
  z.object({
    ...identity,
    type: z.literal("GET_ROWS"),
    page: z.number().int().min(0).max(1999),
  }),
  z.object({ ...identity, type: z.literal("VALIDATE_INVENTORY"), mapping }),
  z.object({
    ...identity,
    type: z.literal("GET_ISSUES"),
    mapping,
    page: z.number().int().min(0).max(11999),
    filter: z
      .object({
        field: inventoryField.nullable(),
        code: z.enum(ISSUE_CODES).nullable(),
      })
      .strict(),
  }),
  z.object({
    ...identity,
    type: z.literal("GET_DUPLICATES"),
    mapping,
    page: z.number().int().min(0).max(1999),
  }),
  z.object({
    ...identity,
    type: z.literal("PREVIEW_DUPLICATE"),
    mapping,
    retainedRowId: z.string().min(1).max(100),
  }),
  z.object({
    ...identity,
    type: z.literal("PREVIEW_FILL"),
    mapping,
    field: inventoryField,
    value: z.string().max(65536),
  }),
  z.object({
    ...identity,
    type: z.literal("PREVIEW_VALUE_MAP"),
    mapping,
    field: inventoryField,
    from: cellValue,
    to: cellValue,
  }),
  z.object({
    ...identity,
    type: z.literal("PREVIEW_CELL"),
    mapping,
    field: inventoryField,
    rowId: z.string().regex(/^row:[1-9]\d{0,5}$/),
    value: cellValue,
  }),
  z.object({
    ...identity,
    type: z.literal("PREVIEW_TRIM"),
    mapping,
    field: inventoryField,
  }),
  z.object({
    ...identity,
    type: z.literal("COMMIT_REPAIR"),
    previewId: z.string().min(1),
    discardRedo: z.boolean().optional(),
  }),
  z.object({
    ...identity,
    type: z.literal("PREVIEW_DATE"),
    mapping,
    format: z.enum(["DD/MM/YYYY", "MM/DD/YYYY"]),
  }),
  z.object({
    ...identity,
    type: z.literal("EXPORT"),
    mapping,
    options: exportOptions,
  }),
  z.object({ ...identity, type: z.literal("DOWNLOAD_RECIPE"), mapping }),
  z.object({
    ...identity,
    type: z.literal("PREVIEW_RECIPE"),
    text: z.string().max(RECIPE_BYTES),
  }),
  z.object({
    ...identity,
    type: z.literal("MOVE_HISTORY"),
    mapping,
    direction: z.enum(["undo", "redo"]),
  }),
  z.object({ ...identity, type: z.literal("CANCEL") }),
]);
