# Destination schema v1 contract

The current workbench still uses the built-in inventory destination. This guide
specifies the implemented domain reader and scalar rules; it does not claim that
custom schema selection, worker messages, recipe binding or custom-schema exports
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

`unique` declares a whole-dataset exact-string constraint. Scalar validation
cannot establish uniqueness. Today the stock inventory's canonical two-pass
validator enforces Asset ID uniqueness and duplicate exclusions; generalized
per-field uniqueness, optional mappings and schema-bound recipes/exports remain
integration work. Do not label custom schema rows clean using scalar checks alone.

Contributor verification: `npm run check`, `npm test`, `npm run build`, then
`npm run test:e2e:local` on this Mac. Schema tests cover roundtrips, byte/dimension
limits, duplicate IDs, invalid options and exact enums. Scalar tests cover
precision preservation, optional values and compatibility of the stock inventory
field definitions. Existing worker/export/recipe tests exercise the shared stock
rules. Linux CI must still pass all three browsers before merge.
