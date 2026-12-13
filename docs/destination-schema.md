# Destination schema v1 contract

The current workbench still uses the built-in inventory destination. This guide
specifies the implemented domain reader, mapping, validation and export rules; it does not claim that
custom schema selection, recipe binding or custom-schema exports
are available in the UI yet. Those integrations must land together before custom
schemas can drive a workbench session.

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
stable record ID, physical source line and field-specific reason codes. Complete
exports block on any rejected row unless partial export consent is explicit.
Spreadsheet safety, the 40 MiB combined byte bound, bounded safety examples and
cancellation use the stock export path. Scalar precision is never converted to a
JS number. These functions require a schema already accepted by the JSON reader.

Stock inventory validation, issue browsing and exports now use these shared
contracts. The UI and mutation/download/export worker commands still select stock
inventory only. The worker additionally supports read-only schema-v2 recipe
inspection, described in [recipes.md](recipes.md#worker-inspection-contract).
Custom schema selection, schema-bound recipe commit/history and receipt metadata
must land together next. Opt-in session persistence remains unfinished. Do not
present these domain APIs as an available custom-schema operator journey.

Contributor verification: `npm run check`, `npm test`, `npm run build`, then
`npm run test:e2e:local` on this Mac. Schema tests cover roundtrips, byte/dimension
limits, duplicate IDs, invalid options and exact enums. Scalar tests cover
precision preservation, optional values and compatibility of the stock inventory
field definitions. Existing worker/export/recipe tests exercise the shared stock
rules. Linux CI must still pass all three browsers before merge.
