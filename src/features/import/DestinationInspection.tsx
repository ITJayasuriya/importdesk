import { useEffect, useRef, useState } from "react";
import { readUtf8 } from "../../domain/utf8";
import {
  readDestinationSchema,
  SCHEMA_BYTES,
  type DestinationSchema,
} from "../../domain/destination-schema";
import {
  destinationMappingProblems,
  suggestDestinationMapping,
  type DestinationMapping,
} from "../../domain/schema-mapping";
import type { IssueFilter } from "../../domain/issues";
import type { Reply } from "../../worker/protocol";
import { IssueReview } from "../review/IssueReview";
import { RecipePreview } from "../history/RecipePreview";
import styles from "../../app/workbench.module.css";

type Props = {
  headers: string[];
  busy: boolean;
  stepCount: number;
  preview: Extract<Reply, { type: "destination_recipe_preview" }> | null;
  onPreview: (text: string, mapping: DestinationMapping) => void;
  onApply: () => void;
  result:
    | (Reply & {
        type: "destination_schema_inspected" | "destination_recipe_inspected";
      })
    | null;
  onChange: () => void;
  onInspect: (
    text: string,
    mapping: DestinationMapping,
    page: number,
    filter: IssueFilter<string>,
  ) => void;
};

export function DestinationInspection({
  headers,
  busy,
  stepCount,
  preview,
  onPreview,
  onApply,
  result,
  onChange,
  onInspect,
}: Props) {
  const [schema, setSchema] = useState<DestinationSchema | null>(null);
  const [schemaUrl, setSchemaUrl] = useState("");
  useEffect(() => {
    if (!schema) {
      setSchemaUrl("");
      return;
    }
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(schema, null, 2) + "\n"], {
        type: "application/json",
      }),
    );
    setSchemaUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [schema]);
  const [mapping, setMapping] = useState<DestinationMapping>({});
  const [confirmed, setConfirmed] = useState(false);
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [reading, setReading] = useState(false);
  const [error, setError] = useState("");
  const errorFocus = useRef<HTMLParagraphElement>(null);
  const readId = useRef(0);
  useEffect(
    () => () => {
      readId.current++;
    },
    [],
  );
  useEffect(() => {
    if (error) errorFocus.current?.focus();
  }, [error]);
  const problems = schema
    ? destinationMappingProblems(schema.fields, mapping, headers)
    : [];
  const unmapped = headers.flatMap((header, index) =>
    Object.values(mapping).includes(index) ? [] : [`${header} (#${index + 1})`],
  );
  return (
    <section
      aria-labelledby="destination-heading"
      className={`${styles.panel} ${styles.repairReview}`}
    >
      <h2 id="destination-heading" tabIndex={-1}>
        Inspect a custom destination
      </h2>
      <p>
        Load a constrained schema JSON and confirm its source columns. Inspect
        original values, or preview activating these rules for repairs and
        exports. Activation starts from the original and replaces all repair
        history, including redo steps.
      </p>
      <label>
        Choose destination schema JSON
        <input
          type="file"
          accept=".json,application/json"
          disabled={busy || reading}
          onChange={async (event) => {
            const file = event.target.files?.[0];
            if (!file) return;
            const id = ++readId.current;
            setSchema(null);
            setMapping({});
            setConfirmed(false);
            setReplaceConfirmed(false);
            setError("");
            onChange();
            setReading(true);
            try {
              if (file.size > SCHEMA_BYTES)
                throw new Error("Schema exceeds 256 KiB UTF-8.");
              const next = readDestinationSchema(await readUtf8(file));
              if (id !== readId.current) return;
              setSchema(next);
              setMapping(suggestDestinationMapping(next.fields, headers));
            } catch (error) {
              if (id === readId.current)
                setError(
                  error instanceof Error
                    ? error.message
                    : "Could not read schema. Choose it again.",
                );
            } finally {
              if (id === readId.current) setReading(false);
            }
          }}
        />
      </label>
      {reading && <p role="status">Reading destination schema…</p>}
      {error && (
        <p ref={errorFocus} tabIndex={-1} role="alert" className={styles.error}>
          {error}
        </p>
      )}
      {schema && (
        <>
          <h3>
            <bdi>{schema.label}</bdi> · schema v{schema.version}
          </h3>
          <p>
            Dates require real YYYY-MM-DD values. Integers and decimals stay
            strings. Enum values and unique keys use exact string comparison.
            Optional fields may remain unmapped.
          </p>
          {schemaUrl && (
            <p>
              <a href={schemaUrl} download={`${schema.id}-schema.json`}>
                Download destination schema JSON
              </a>
            </p>
          )}
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (confirmed && !problems.length)
                onInspect(JSON.stringify(schema), mapping, 0, {
                  field: null,
                  code: null,
                });
            }}
          >
            <fieldset disabled={busy || reading}>
              <legend>Custom destination ← source column</legend>
              <div className={styles.mappingGrid}>
                {schema.fields.map((field) => (
                  <div key={field.id}>
                    <label htmlFor={`destination-${field.id}`}>
                      <bdi>{field.label}</bdi>
                    </label>
                    <select
                      id={`destination-${field.id}`}
                      aria-describedby={`destination-rule-${field.id}`}
                      value={mapping[field.id] ?? ""}
                      onChange={(event) => {
                        setMapping({
                          ...mapping,
                          [field.id]:
                            event.target.value === ""
                              ? null
                              : Number(event.target.value),
                        });
                        setConfirmed(false);
                        setReplaceConfirmed(false);
                        onChange();
                      }}
                    >
                      <option value="">
                        {field.required
                          ? "Choose source column"
                          : "Leave optional field unmapped"}
                      </option>
                      {headers.map((header, index) => (
                        <option key={index} value={index}>
                          {header} (#{index + 1})
                        </option>
                      ))}
                    </select>
                    <small id={`destination-rule-${field.id}`}>
                      {field.type} · {field.required ? "required" : "optional"}
                      {field.unique ? " · unique" : ""}
                      {field.type === "enum"
                        ? ` · allowed: ${field.values.map((value) => JSON.stringify(value)).join(", ")}`
                        : ""}
                    </small>
                  </div>
                ))}
              </div>
              {problems.length > 0 && (
                <div className={styles.error}>
                  <p>Resolve mapping before inspection:</p>
                  <ul>
                    {problems.map((problem) => (
                      <li key={problem}>{problem}</li>
                    ))}
                  </ul>
                </div>
              )}
              {unmapped.length > 0 && (
                <p className={styles.filename}>
                  Unmapped source columns: {unmapped.join(", ")}. Originals
                  remain available above.
                </p>
              )}
              <label className={styles.check}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  disabled={problems.length > 0}
                  onChange={(event) => {
                    setConfirmed(event.target.checked);
                    setReplaceConfirmed(false);
                    onChange();
                  }}
                />
                I confirm the custom destination rules and mappings
              </label>
              <button
                className={styles.primary}
                type="submit"
                disabled={!confirmed || problems.length > 0}
              >
                Inspect destination values
              </button>
            </fieldset>
          </form>
          {confirmed && (
            <>
              <label className={styles.check}>
                <input
                  type="checkbox"
                  disabled={busy}
                  checked={replaceConfirmed}
                  onChange={(event) => {
                    setReplaceConfirmed(event.target.checked);
                    onChange();
                  }}
                />
                I confirm replacing the active destination and all repair
                history, including redo steps, with these mappings and no
                repairs
              </label>
              <button
                disabled={busy || !replaceConfirmed}
                onClick={() => onPreview(JSON.stringify(schema), mapping)}
              >
                Preview mapped destination
              </button>
              {preview && (
                <RecipePreview
                  preview={preview}
                  fields={schema.fields}
                  mapping={mapping}
                  headers={headers}
                  stepCount={stepCount}
                  idPrefix="destination"
                  busy={busy}
                  blocked={!replaceConfirmed}
                  onApply={onApply}
                />
              )}
              <IssueReview
                idPrefix="destination-issue"
                fields={schema.fields}
                destinationLabel={schema.label}
                busy={busy}
                result={
                  result?.type === "destination_schema_inspected"
                    ? result.issues
                    : null
                }
                onChange={onChange}
                onPage={(page, filter) =>
                  onInspect(JSON.stringify(schema), mapping, page, filter)
                }
              />
            </>
          )}
        </>
      )}
    </section>
  );
}
