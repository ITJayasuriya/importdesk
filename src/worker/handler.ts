import {
  restoreSnapshot,
  validateSnapshot,
  type SessionSnapshot,
} from "../storage/session-snapshot";
import { validateDestination } from "../domain/schema-validation";
import { destinationExclusions } from "../domain/recipe";
import type { DestinationRecipe } from "../domain/recipe";
import { readDestinationSchema } from "../domain/destination-schema";
import { destinationMappingProblems } from "../domain/schema-mapping";
import { destinationIssuePage, issuePage } from "../domain/issues";
import {
  readDestinationRecipe,
  replayDestinationRecipe,
  readRecipe,
  replayRecipe,
  sourceDigest,
} from "../domain/recipe";
import { duplicatePage, selectDuplicate } from "../domain/duplicates";
import { exportDestination, exportInventory } from "../domain/export";
import { validateInventory } from "../domain/validation";
import {
  INVENTORY_SCHEMA,
  mappingProblems,
  type Mapping,
} from "../domain/inventory";
import {
  excludedRowIds,
  fillStep,
  previewRepair,
  repairedRow,
  type RepairStep,
} from "../domain/repair";
import {
  ImportError,
  parseCsv,
  sourceColumnNames,
  type Source,
} from "../domain/csv";
import { matchesReply, type Identity, type Reply } from "./protocol";
import { requestIdentitySchema, requestSchema } from "./request-schema";

export function createHandler(send: (reply: Reply) => void) {
  let job = 0;
  let processing: Identity | undefined;
  let confirmed:
    | {
        identity: Identity;
        source: Source;
        original: Blob;
        originalName: string;
        options: SessionSnapshot["options"];
        steps: RepairStep[];
        cursor: number;
        destination?: DestinationRecipe;
      }
    | undefined;
  let destinationPreview: { id: string; recipe: DestinationRecipe } | undefined;
  let preview:
    | { id: string; steps: RepairStep[]; mapping: Mapping; canCommit: boolean }
    | undefined;
  return async (input: unknown) => {
    const checked = requestSchema.safeParse(input);
    if (!checked.success) {
      const identified = requestIdentitySchema.safeParse(input);
      if (identified.success) {
        const issue = checked.error.issues[0]!;
        send({
          ...identified.data,
          type: "error",
          code: "REQUEST",
          message: `Request ${issue.path.join(".") || "root"}: ${issue.message}`,
        });
      }
      return;
    }
    const request = checked.data;
    const identity: Identity = {
      requestId: request.requestId,
      sessionId: request.sessionId,
      revision: request.revision,
    };
    if (request.type === "CANCEL") {
      if (!processing || !matchesReply(identity, processing)) return;
      job++;
      preview = undefined;
      destinationPreview = undefined;
      send({ ...identity, type: "cancelled" });
      return;
    }
    processing = identity;
    const activeJob = ++job;
    const cancelled = () => job !== activeJob;
    const pendingDestination = destinationPreview;
    destinationPreview = undefined;
    const pending = preview;
    preview = undefined;
    try {
      if (request.type === "IMPORT") {
        const source = await parseCsv(request.file, request.options, {
          cancelled,
          progress: (rows) => {
            if (!cancelled()) send({ ...identity, type: "progress", rows });
          },
        });
        if (cancelled()) return;
        // Replace original and repairs together only after the import succeeds.
        confirmed = {
          identity,
          source,
          original: request.file,
          originalName:
            request.file instanceof File ? request.file.name : "source.csv",
          options: request.options,
          steps: [],
          cursor: 0,
        };
        send({
          ...identity,
          type: "imported",
          headers: sourceColumnNames(source),
          total: source.rows.length,
          rows: source.rows.slice(0, 50),
        });
        return;
      }
      if (request.type === "RESTORE_SESSION") {
        if (!request.replaceCurrent)
          throw new Error(
            "Confirm replacing the open workbench, including redo history.",
          );
        // Existing sessions require an exact revision; a fresh worker starts at zero.
        if (
          confirmed
            ? confirmed.identity.sessionId !== identity.sessionId ||
              confirmed.identity.revision !== identity.revision
            : identity.revision !== 0
        )
          throw new Error(
            "Source session is unavailable. Import the file again.",
          );
        const restored = await restoreSnapshot(request.snapshot, cancelled);
        if (!restored || cancelled()) return;
        const { snapshot, source } = restored;
        const steps = snapshot.recipe.steps.slice(0, snapshot.cursor);
        const result = await validateDestination(
          source,
          snapshot.recipe.destination.fields,
          snapshot.recipe.mapping,
          cancelled,
          (row) => repairedRow(row, steps),
          undefined,
          destinationExclusions(snapshot.recipe, steps),
        );
        if (!result || cancelled()) return;
        const newRevision = identity.revision + 1;
        confirmed = {
          identity: { ...identity, revision: newRevision },
          source,
          original: snapshot.original,
          originalName: snapshot.originalName,
          options: snapshot.options,
          steps: snapshot.recipe.steps,
          cursor: snapshot.cursor,
          destination: snapshot.recipe,
        };
        send({
          ...identity,
          type: "session_restored",
          snapshotName: snapshot.originalName,
          headers: sourceColumnNames(source),
          total: source.rows.length,
          rows: source.rows.slice(0, 50),
          destination: snapshot.recipe.destination,
          mapping: snapshot.recipe.mapping,
          newRevision,
          stepCount: snapshot.cursor,
          redoCount: snapshot.recipe.steps.length - snapshot.cursor,
          result,
        });
        return;
      }
      if (
        !confirmed ||
        confirmed.identity.sessionId !== request.sessionId ||
        confirmed.identity.revision !== request.revision
      )
        throw new Error(
          "Source session is unavailable. Import the file again.",
        );
      const session = confirmed;
      const activeSteps = session.steps.slice(0, session.cursor);
      if (request.type === "PREPARE_SESSION") {
        const recipe = readDestinationRecipe(
          JSON.stringify({
            version: 2,
            destination: session.destination?.destination ?? INVENTORY_SCHEMA,
            mapping: session.destination?.mapping ?? request.mapping,
            source: {
              headers: session.source.headers,
              digest: await sourceDigest(session.source, cancelled),
            },
            steps: session.steps,
          }),
        );
        if (cancelled()) return;
        const snapshot = await validateSnapshot(
          {
            version: 1,
            originalName: session.originalName,
            original: session.original,
            options: session.options,
            recipe,
            cursor: session.cursor,
          },
          cancelled,
        );
        if (!snapshot || cancelled()) return;
        send({ ...identity, type: "session_prepared", snapshot });
        return;
      }
      if (request.type === "GET_ROWS") {
        send({
          ...identity,
          type: "page",
          page: request.page,
          rows: session.source.rows.slice(
            request.page * 50,
            (request.page + 1) * 50,
          ),
        });
        return;
      }

      if (
        request.type === "GET_DESTINATION_DUPLICATES" ||
        request.type === "PREVIEW_DESTINATION_DUPLICATE"
      ) {
        const destination = session.destination;
        if (
          !destination ||
          !destination.destination.fields.some(
            ({ id, unique }) =>
              unique && destination.mapping[id] === request.column,
          )
        )
          throw new Error("Choose a mapped unique destination field.");
        if (request.type === "GET_DESTINATION_DUPLICATES") {
          const result = await duplicatePage(
            session.source,
            request.column,
            request.page,
            cancelled,
            (row) => repairedRow(row, activeSteps),
            excludedRowIds(activeSteps),
          );
          if (result && !cancelled())
            send({ ...identity, type: "destination_duplicates", result });
          return;
        }
      }
      if (
        request.type === "PREVIEW_DESTINATION_SCHEMA" ||
        request.type === "PREVIEW_DESTINATION_RECIPE" ||
        request.type === "PREVIEW_DESTINATION_STEP" ||
        request.type === "PREVIEW_DESTINATION_DUPLICATE"
      ) {
        if (
          request.type === "PREVIEW_DESTINATION_STEP" ||
          request.type === "PREVIEW_DESTINATION_DUPLICATE"
        ) {
          if (!session.destination)
            throw new Error("No custom destination recipe is active.");
          if (session.cursor < session.steps.length && !request.discardRedo)
            throw new Error(
              "Confirm discarding redo steps before previewing a new repair.",
            );
        }
        const choice =
          request.type === "PREVIEW_DESTINATION_DUPLICATE"
            ? await selectDuplicate(
                session.source,
                request.column,
                request.retainedRowId,
                cancelled,
                (row) => repairedRow(row, activeSteps),
                excludedRowIds(activeSteps),
              )
            : null;
        if (
          request.type === "PREVIEW_DESTINATION_DUPLICATE" &&
          (!choice || cancelled())
        )
          return;
        // Mapped schemas and appended repairs use the same validated recipe/atomic commit as imports.
        let recipe: DestinationRecipe;
        if (request.type === "PREVIEW_DESTINATION_RECIPE") {
          recipe = readDestinationRecipe(request.text);
        } else {
          const content =
            request.type === "PREVIEW_DESTINATION_SCHEMA"
              ? {
                  version: 2,
                  destination: readDestinationSchema(request.text),
                  mapping: request.mapping,
                  steps: [],
                }
              : {
                  ...session.destination,
                  steps: [
                    ...activeSteps,
                    request.type === "PREVIEW_DESTINATION_DUPLICATE"
                      ? choice!.step
                      : request.step,
                  ],
                };
          recipe = readDestinationRecipe(
            JSON.stringify({
              ...content,
              source: {
                headers: session.source.headers,
                digest: await sourceDigest(session.source, cancelled),
              },
            }),
          );
        }
        const steps = await replayDestinationRecipe(
          recipe,
          session.source,
          cancelled,
        );
        if (!steps || cancelled()) return;
        const exclusions = destinationExclusions(recipe, steps);
        const result = await validateDestination(
          session.source,
          recipe.destination.fields,
          recipe.mapping,
          cancelled,
          (row) => repairedRow(row, steps),
          undefined,
          exclusions,
        );
        if (!result || cancelled()) return;
        destinationPreview = {
          id: request.requestId,
          recipe: { ...recipe, steps },
        };
        send({
          ...identity,
          type: "destination_recipe_preview",
          origin: request.type,
          ...(choice ? { duplicate: choice.preview } : {}),
          destination: recipe.destination,
          mapping: recipe.mapping,
          result,
          stepCount: steps.length,
          examples: session.source.rows.slice(0, 50).map((original) => ({
            original,
            repaired: repairedRow(original, steps),
            excluded: exclusions.has(original.rowId),
          })),
        });
        return;
      }
      if (
        request.type === "COMMIT_DESTINATION_RECIPE" ||
        request.type === "MOVE_DESTINATION_HISTORY"
      ) {
        let recipe: DestinationRecipe;
        let cursor: number;
        if (request.type === "COMMIT_DESTINATION_RECIPE") {
          if (
            !pendingDestination ||
            pendingDestination.id !== request.previewId
          )
            throw new Error(
              "Preview this destination recipe again before applying it.",
            );
          if (!request.replaceCurrent)
            throw new Error(
              "Confirm replacing the current destination and entire repair history, including redo steps.",
            );
          recipe = pendingDestination.recipe;
          cursor = recipe.steps.length;
        } else {
          if (!session.destination)
            throw new Error("No custom destination recipe is active.");
          recipe = session.destination;
          cursor = session.cursor + (request.direction === "undo" ? -1 : 1);
          if (cursor < 0 || cursor > session.steps.length)
            throw new Error(
              "No destination recipe step to " + request.direction + ".",
            );
        }
        const steps = recipe.steps.slice(0, cursor);
        const result = await validateDestination(
          session.source,
          recipe.destination.fields,
          recipe.mapping,
          cancelled,
          (row) => repairedRow(row, steps),
          undefined,
          destinationExclusions(recipe, steps),
        );
        if (!result || cancelled()) return;
        // Publish schema, full history, cursor and revision together after validation succeeds.
        session.destination = recipe;
        session.steps = recipe.steps;
        session.cursor = cursor;
        session.identity = { ...identity, revision: identity.revision + 1 };
        send({
          ...identity,
          type: "destination_recipe_committed",
          destination: recipe.destination,
          mapping: recipe.mapping,
          newRevision: session.identity.revision,
          result,
          stepCount: cursor,
          redoCount: session.steps.length - cursor,
        });
        return;
      }
      if (request.type === "INSPECT_DESTINATION_SCHEMA") {
        const destination = readDestinationSchema(request.text);
        if (
          Object.keys(request.mapping).some(
            (id) => !destination.fields.some((field) => field.id === id),
          ) ||
          destination.fields.some(
            (field) => !Object.hasOwn(request.mapping, field.id),
          )
        )
          throw new Error(
            "Declare exactly one mapping for every destination field.",
          );
        const problems = destinationMappingProblems(
          destination.fields,
          request.mapping,
          sourceColumnNames(session.source),
        );
        if (problems.length) throw new Error(problems.join(" "));
        const issues = await destinationIssuePage(
          session.source,
          destination.fields,
          request.mapping,
          request.page,
          request.filter,
          cancelled,
        );
        if (!issues || cancelled()) return;
        send({
          ...identity,
          type: "destination_schema_inspected",
          destination,
          mapping: request.mapping,
          stepCount: 0,
          issues,
        });
        return;
      }
      if (request.type === "INSPECT_DESTINATION_RECIPE") {
        const recipe = readDestinationRecipe(request.text);
        const steps = await replayDestinationRecipe(
          recipe,
          session.source,
          cancelled,
        );
        if (!steps || cancelled()) return;
        const exclusions = destinationExclusions(recipe, steps);
        const issues = await destinationIssuePage(
          session.source,
          recipe.destination.fields,
          recipe.mapping,
          request.page,
          request.filter,
          cancelled,
          (row) => repairedRow(row, steps),
          exclusions,
        );
        if (!issues || cancelled()) return;
        // Inspection never installs steps or creates a committable inventory preview.
        send({
          ...identity,
          type: "destination_recipe_inspected",
          destination: recipe.destination,
          mapping: recipe.mapping,
          stepCount: steps.length,
          issues,
        });
        return;
      }
      if (
        request.type === "EXPORT_DESTINATION" ||
        request.type === "DOWNLOAD_DESTINATION_RECIPE" ||
        request.type === "GET_DESTINATION_ISSUES"
      ) {
        if (!session.destination)
          throw new Error("No custom destination recipe is active.");
        const destination = session.destination.destination;
        const mapping = session.destination.mapping;
        const exclusions = destinationExclusions(
          session.destination,
          activeSteps,
        );
        if (request.type === "GET_DESTINATION_ISSUES") {
          const result = await destinationIssuePage(
            session.source,
            destination.fields,
            mapping,
            request.page,
            request.filter,
            cancelled,
            (row) => repairedRow(row, activeSteps),
            exclusions,
          );
          if (!result || cancelled()) return;
          send({ ...identity, type: "destination_issues", result });
          return;
        }
        const text = JSON.stringify({
          version: 2,
          destination,
          source: {
            headers: session.source.headers,
            digest: await sourceDigest(session.source, cancelled),
          },
          mapping,
          steps: activeSteps,
        });
        const recipe = readDestinationRecipe(text);
        if (
          !(await replayDestinationRecipe(recipe, session.source, cancelled)) ||
          cancelled()
        )
          return;
        if (request.type === "DOWNLOAD_DESTINATION_RECIPE") {
          send({
            ...identity,
            type: "destination_recipe_downloaded",
            file: new Blob([text], { type: "application/json" }),
          });
          return;
        }
        const result = await exportDestination(
          session.source,
          destination.fields,
          mapping,
          request.options,
          cancelled,
          (row) => repairedRow(row, activeSteps),
          exclusions,
        );
        if (!result || cancelled()) return;
        send({
          ...identity,
          type: "destination_exported",
          result: {
            ...result,
            receipt: {
              ...result.receipt,
              snapshot: {
                version: 1,
                revision: identity.revision,
                exportedAt: new Date().toISOString(),
                destination,
                recipe,
              },
            },
          },
        });
        return;
      }
      if (session.destination)
        throw new Error(
          "A custom destination is active. Use destination commands or reimport the source before inventory repairs.",
        );
      if (request.type === "DOWNLOAD_RECIPE" || request.type === "EXPORT") {
        const text = JSON.stringify({
          version: 1,
          schema: "inventory-v1",
          source: {
            headers: session.source.headers,
            digest: await sourceDigest(session.source, cancelled),
          },
          mapping: request.mapping,
          steps: activeSteps,
        });
        const recipe = readRecipe(text);
        if (
          !(await replayRecipe(recipe, session.source, cancelled)) ||
          cancelled()
        )
          return;
        if (request.type === "EXPORT") {
          const result = await exportInventory(
            session.source,
            request.mapping,
            request.options,
            cancelled,
            (row) => repairedRow(row, activeSteps),
            excludedRowIds(activeSteps),
          );
          if (!result || cancelled()) return;
          send({
            ...identity,
            type: "exported",
            result: {
              ...result,
              receipt: {
                ...result.receipt,
                snapshot: {
                  version: 1,
                  revision: identity.revision,
                  exportedAt: new Date().toISOString(),
                  destination: INVENTORY_SCHEMA,
                  recipe,
                },
              },
            },
          });
          return;
        }
        send({
          ...identity,
          type: "recipe_downloaded",
          file: new Blob([text], { type: "application/json" }),
        });
        return;
      }
      if (request.type === "PREVIEW_RECIPE") {
        const recipe = readRecipe(request.text);
        const steps = await replayRecipe(recipe, session.source, cancelled);
        if (!steps || cancelled()) return;
        const result = await validateInventory(
          session.source,
          recipe.mapping,
          cancelled,
          (row) => repairedRow(row, steps),
          undefined,
          excludedRowIds(steps),
        );
        if (!result || cancelled()) return;
        // A recipe replaces the entire repair list, including an explicit empty reset.
        const excluded = excludedRowIds(steps);
        preview = {
          id: request.requestId,
          steps,
          mapping: recipe.mapping,
          canCommit:
            session.cursor < session.steps.length ||
            JSON.stringify(steps) !== JSON.stringify(activeSteps),
        };
        send({
          ...identity,
          type: "recipe_preview",
          mapping: recipe.mapping,
          canCommit: preview.canCommit,
          stepCount: steps.length,
          result,
          examples: session.source.rows.slice(0, 50).map((original) => ({
            original,
            repaired: repairedRow(original, steps),
            excluded: excluded.has(original.rowId),
          })),
        });
        return;
      }
      const excluded = excludedRowIds(activeSteps);
      if (request.type === "GET_ISSUES") {
        const result = await issuePage(
          session.source,
          request.mapping,
          request.page,
          request.filter,
          cancelled,
          (row) => repairedRow(row, activeSteps),
          excluded,
        );
        if (!result || cancelled()) return;
        send({ ...identity, type: "issues", result });
        return;
      }
      if (request.type === "GET_DUPLICATES") {
        const problems = mappingProblems(
          request.mapping,
          sourceColumnNames(session.source),
        );
        if (problems.length) throw new Error(problems.join(" "));
        const result = await duplicatePage(
          session.source,
          request.mapping.asset_id!,
          request.page,
          cancelled,
          (row) => repairedRow(row, activeSteps),
          excluded,
        );
        if (!result || cancelled()) return;
        send({ ...identity, type: "duplicates", result });
        return;
      }
      if (
        request.type === "PREVIEW_FILL" ||
        request.type === "PREVIEW_TRIM" ||
        request.type === "PREVIEW_VALUE_MAP" ||
        request.type === "PREVIEW_CELL" ||
        request.type === "PREVIEW_DATE" ||
        request.type === "PREVIEW_DUPLICATE"
      ) {
        if (activeSteps.length >= 100)
          throw new Error(
            "This alpha supports up to 100 repair steps. Reimport the original to start again.",
          );
        const problems = mappingProblems(
          request.mapping,
          sourceColumnNames(session.source),
        );
        if (problems.length) throw new Error(problems.join(" "));
        if (request.type === "PREVIEW_DUPLICATE") {
          const selection = await selectDuplicate(
            session.source,
            request.mapping.asset_id!,
            request.retainedRowId,
            cancelled,
            (row) => repairedRow(row, activeSteps),
            excluded,
          );
          if (!selection || cancelled()) return;
          preview = {
            id: request.requestId,
            steps: [...activeSteps, selection.step],
            mapping: request.mapping,
            canCommit: selection.preview.affected > 0,
          };
          send({
            ...identity,
            type: "duplicate_preview",
            preview: selection.preview,
          });
          return;
        }
        let step: RepairStep;
        switch (request.type) {
          case "PREVIEW_DATE":
            step = {
              column: request.mapping.inspection_date!,
              format: request.format,
            };
            break;
          case "PREVIEW_TRIM":
            step = {
              operation: "trim",
              column: request.mapping[request.field]!,
            };
            break;
          case "PREVIEW_VALUE_MAP":
            step = {
              operation: "map-value",
              column: request.mapping[request.field]!,
              from: request.from,
              to: request.to,
            };
            break;
          case "PREVIEW_CELL":
            if (!session.source.rows.some((row) => row.rowId === request.rowId))
              throw new Error("Choose an existing source record number.");
            if (excluded.has(request.rowId))
              throw new Error(
                "This record is excluded by duplicate review. Undo that selection before editing it.",
              );
            step = {
              operation: "set-cell",
              column: request.mapping[request.field]!,
              rowId: request.rowId,
              value: request.value,
            };
            break;
          case "PREVIEW_FILL":
            step = fillStep(
              session.source,
              request.mapping,
              request.field,
              request.value,
            );
        }
        const result = await previewRepair(
          session.source,
          activeSteps,
          step,
          cancelled,
        );
        if (!result || cancelled()) return;
        preview = {
          id: request.requestId,
          steps: [...activeSteps, step],
          mapping: request.mapping,
          canCommit: result.affected > 0,
        };
        send({ ...identity, type: "repair_preview", preview: result });
        return;
      }
      const mapping =
        request.type === "COMMIT_REPAIR" ? pending?.mapping : request.mapping;
      if (!mapping)
        throw new Error("Preview this repair again before applying it.");
      const problems = mappingProblems(
        mapping,
        sourceColumnNames(session.source),
      );
      if (problems.length) throw new Error(problems.join(" "));
      let steps = activeSteps;
      let cursor = session.cursor;
      if (request.type === "MOVE_HISTORY") {
        cursor += request.direction === "undo" ? -1 : 1;
        if (cursor < 0 || cursor > session.steps.length)
          throw new Error("No recipe step to " + request.direction + ".");
        steps = session.steps.slice(0, cursor);
      }
      if (request.type === "COMMIT_REPAIR") {
        if (!pending || pending.id !== request.previewId || !pending.canCommit)
          throw new Error("Preview this repair again before applying it.");
        if (session.cursor < session.steps.length && !request.discardRedo)
          throw new Error(
            "Confirm discarding redo steps before applying a new repair.",
          );
        steps = pending.steps;
        cursor = steps.length;
      }
      const result = await validateInventory(
        session.source,
        mapping,
        cancelled,
        (row) => repairedRow(row, steps),
        undefined,
        excludedRowIds(steps),
      );
      if (!result || cancelled()) return;
      if (request.type === "COMMIT_REPAIR" || request.type === "MOVE_HISTORY") {
        if (request.type === "COMMIT_REPAIR") session.steps = steps;
        session.cursor = cursor;
        session.identity = { ...identity, revision: identity.revision + 1 };
        send({
          ...identity,
          type: "repair_committed",
          newRevision: session.identity.revision,
          result,
          stepCount: cursor,
          redoCount: session.steps.length - cursor,
        });
      } else send({ ...identity, type: "validated", result });
    } catch (error) {
      if (cancelled()) return;
      send({
        ...identity,
        type: "error",
        code: error instanceof ImportError ? error.code : "REQUEST",
        message:
          error instanceof Error
            ? error.message
            : "Processing failed. The source was not changed; retry the file.",
      });
    }
  };
}
