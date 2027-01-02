# Destination schema v1 contract

This branch supports local schema-file loading, explicit mapping/rule confirmation,
schema JSON download and paginated inspection of original source values. Inspection
leaves the active destination unchanged. **Preview mapped destination** can activate
the confirmed schema and mappings after explicit replacement consent, without
writing recipe JSON. Custom repair, history, CSV export and saved-session controls
then use those rules. The deployed site may lag this branch; consult
[STATUS.md](STATUS.md) for its tested revision.

Schema files must contain valid UTF-8 JSON. A UTF-8 BOM is supported. Invalid
byte sequences produce a focused error before any rules or mapping suggestions
appear; the active workbench remains unchanged. Re-export the file as UTF-8 and
choose it again. Valid Unicode labels and enum values retain their exact strings.

## Try the synthetic parts inspection

1. Select the repository's `fixtures/parts.csv`, confirm comma and header settings,
   then choose **Import source preview**. There are three source rows.
2. Under **Inspect a custom destination**, choose `fixtures/parts-schema.json`.
   Serial, Cost and Status map by unambiguous header name. Notes is optional and
   remains unmapped. All rules appear beneath their source selectors.
3. Choose **Download destination schema JSON** to keep the validated rules locally.
   This download contains schema definitions only, without source cells, mapping
   or repairs. It can be selected again with the same schema-file control.
4. Confirm the custom rules and mappings, then **Inspect destination values**.
   Expect two issues: row:2 Cost `DECIMAL_FORMAT` for `bad`, and row:3 Status
   `ENUM_VALUE` for lowercase `ready`. These are two issues, not a row-total receipt.
5. Filter to Cost and `DECIMAL_FORMAT`, then **Browse matching issues**. One issue
   remains. The issue heading receives focus after processing; pages contain at
   most 50 issues. Inspect the original table: `000001` and the exact decimal
   `1.234567890123456789` are unchanged. No conversion or repair happened.
6. Change Cost's source column to Serial: duplicate-column errors block inspection,
   consent is revoked and stale results disappear. Restore Cost and explicitly
   reconfirm before checking again. An invalid schema produces a focused error;
   choose a valid file to recover. A source replacement or repair revision clears
   the custom inspection so old results cannot describe a new source.

These fixtures are fictional and contain no personal information. Inspection,
download and reload work offline after the app loads. They create no storage
entries and send no file payload. Refresh still clears the session.

## Activate the mapped rules and repair the parts fixture

1. After confirming the rules and mappings above, review the replacement checkbox.
   It replaces the active destination and **all repair history, including redo**,
   with these mappings and zero repairs. Download existing recipes or save the
   current session first if you need to keep that work.
2. Check that consent and choose **Preview mapped destination**. Expect three
   originals, one accepted row and two rejected rows. The before/after cells are
   identical: activation applies rules, not automatic repairs. Notes remains
   unmapped. No active destination or history has changed yet.
3. Choose **Replace with 0 recipe steps**. Focus moves to **Repair custom
   destination values**. For Status, preview/apply an exact mapping from `ready`
   to `Ready`. For Cost, preview/apply a targeted cell edit of record 2 to `2.75`.
   All three rows now pass. Undo/redo each change to inspect its effect.
4. Prepare the default spreadsheet-safe export and download the three accepted
   rows. Serial `000001` and Cost `1.234567890123456789` remain exact strings;
   optional Notes exports as an empty cell. Prepare/download the custom recipe.
5. Re-import the original parts CSV, choose the downloaded recipe under **Replay
   a custom destination recipe**, confirm replacement, preview and apply its two
   steps. Prepare the same export: its CSV must be byte-identical. Row-specific
   edits require the identical original, not just matching headers.

Changing a mapping or replacement consent clears the preview and requires a fresh
preview. Inspection, paging, downloads or other worker commands also consume it;
an obsolete preview cannot replace the current destination. Activation never
writes browser storage; use [explicit saved sessions](saved-sessions.md) if desired.

## JSON contract

`readDestinationSchema(text)` accepts local JSON up to 256 KiB UTF-8. Invalid JSON,
unknown properties, unsupported versions and invalid fields throw a path-specific
error before any caller replaces an active destination. There are no remote
references, executable options, defaults, coercion or user-provided regexes.

```json
{
  "version": 1,
  "id": "equipment-v1",
  "label": "Equipment intake",
  "fields": [
    {
      "id": "asset_id",
      "label": "Asset ID",
      "type": "string",
      "required": true,
      "unique": true
    },
    {
      "id": "cost",
      "label": "Cost",
      "type": "decimal",
      "required": false,
      "unique": false
    },
    {
      "id": "condition",
      "label": "Condition",
      "type": "enum",
      "required": true,
      "unique": false,
      "values": ["New", "Used", "Needs inspection"]
    }
  ]
}
```

All properties shown for a field are mandatory; `values` is required only for enum
fields and rejected on other types. A schema has 1–50 fields with distinct IDs.
Field IDs begin with a lowercase ASCII letter and contain only lowercase letters,
digits and underscores, at most 64 characters. Schema IDs additionally allow
hyphens. Labels are nonblank strings up to 100 UTF-16 code units. Enum lists have
1–200 distinct exact nonblank strings, each at most 1,024 UTF-16 code units; the
whole JSON byte limit still applies. Labels and values are preserved verbatim.

| Type    | Nonempty accepted values                                          |
| ------- | ----------------------------------------------------------------- |
| string  | Any source string, including leading zeroes and whitespace        |
| integer | Optional minus, then `0` or nonzero digit followed by digits      |
| decimal | Integer syntax, optionally followed by dot and one or more digits |
| date    | Exact Gregorian `YYYY-MM-DD`, years 0001–9999                     |
| enum    | Exact member of `values`; case and whitespace are significant     |

Empty, absent and whitespace-only cells receive `REQUIRED_EMPTY` or
`REQUIRED_MISSING` when required; optional fields accept them as absent. This rule
runs before type validation. Integer and decimal checks never convert to a JS
number: long precision, `-0` and decimal trailing zeroes survive unchanged. `01`,
`+1`, `1e3`, locale commas, surrounding whitespace and incomplete decimals are
rejected by numeric types. Date interpretation stays an explicit repair step;
`01/02/2026` never becomes a guessed date. Scalar validation reports a code and
does not mutate source cells.

`suggestDestinationMapping(fields, headers)` proposes only unambiguous normalized
field IDs. `destinationMappingProblems` rejects invalid/reused columns and missing
required mappings; optional fields may be absent or explicitly mapped to null.
Unknown mapping keys do not reserve source columns. These domain functions also
back stock inventory mapping.

`validateDestination` runs all scalar rules and whole-dataset exact-string
uniqueness in two cancellable passes. Every duplicate member receives
`DUPLICATE_ID` on its own destination field (the legacy code name applies to any
unique field). Empty optional cells are not duplicate keys. Multiple unique
columns share one count pass; repaired rows are evaluated once per pass. Examples
are capped at 50 while counts and an optional visitor cover every issue. A row
with several issues is rejected once. Explicit excluded row IDs are omitted from
all uniqueness counts and reported as `DUPLICATE_EXCLUDED` against the declared
mapped unique field recorded for each excluded row. Pass a `ReadonlyMap<rowId, fieldId>`
as the final validation/export argument; combining choices across keys must retain
each row's reviewed key. Final cancellation discards the aggregate.

`exportDestination` revalidates these same definitions before returning clean and
rejected Blobs. It writes fields in destination order; unmapped optional cells
become empty CSV cells. A rejected report retains original cells as JSON plus
stable record ID, physical source line and field-specific reason codes. If a
destination field ID matches a metadata heading (`row_id`, `source_line`,
`reason_codes`, or `original_cells_json`), the metadata heading gains a leading
underscore; destination field names and values stay unchanged. Complete
exports block on any rejected row unless partial export consent is explicit.
Spreadsheet safety, the 40 MiB combined byte bound, bounded safety examples and
cancellation use the stock export path. Scalar precision is never converted to a
JS number. These functions require a schema already accepted by the JSON reader.

Stock inventory validation, issue browsing and exports use these shared contracts.
`INSPECT_DESTINATION_SCHEMA` accepts identity, bounded schema text, an exact mapping
entry for each field (including null for optional unmapped fields), page and field/
reason filter. It revalidates against the worker-owned original and returns
`destination_schema_inspected` with schema/mapping, zero steps and at most 50 issues.
It never creates a committable preview. Every command invalidates old inspection
results. `INSPECT_DESTINATION_RECIPE` separately inspects replayed v2 steps; see
[recipes.md](recipes.md#worker-inspection-contract). Custom-schema recipe replacement/history and validated CSV downloads with bound
receipts now have operator controls; see the custom operator walkthrough in recipes.md.
`PREVIEW_DESTINATION_SCHEMA` accepts identity, bounded schema text and the exact
mapping. The worker builds a v2 empty recipe using its original headers/digest,
then shares recipe validation, replay, counts and single-use atomic commit. The
preview's `origin` identifies the requesting capability so one preview cannot
appear under another capability's Apply button. `COMMIT_DESTINATION_RECIPE` still
requires `replaceCurrent: true`; cancelled/failed previews never install rules or
discard redo. Custom step authoring and opt-in persistence are implemented locally.

Contributor verification: `npm run check`, `npm test`, `npm run build`, then
`npm run test:e2e:local` on this Mac. Schema tests cover roundtrips, byte/dimension
limits, duplicate IDs, invalid options and exact enums. Scalar tests cover
precision preservation, optional values and compatibility of the stock inventory
field definitions. Existing worker/export/recipe tests exercise the shared stock
rules. Linux CI must still pass all three browsers before merge.
