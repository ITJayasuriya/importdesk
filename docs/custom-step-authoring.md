# Custom destination step authoring contract

The worker and operator controls support appending scalar repairs to an active
custom destination. `DestinationReplay` uses the same canonical replay engine
and bounded inspector as imported recipes. [Activate confirmed schema mappings](destination-schema.md#activate-the-mapped-rules-and-repair-the-parts-fixture), import a custom recipe or explicitly
restore a session before using the controls. Custom duplicate selection also has paginated operator review; see
[the duplicate walkthrough](duplicate-review.md#custom-destinations).

## Preview and apply

Send the current session identity and revision, with a fresh request ID:

```ts
{
  type: "PREVIEW_DESTINATION_STEP",
  sessionId,
  requestId: crypto.randomUUID(),
  revision,
  step: { operation: "set-cell", column: 3, rowId: "row:1", value: "Exact" },
  discardRedo: false,
}
```

`step` uses the same closed schema as recipe v2. Supported forms are trim,
exact-value mapping, stable-row cell replacement, missing-value fill, explicit
DD/MM/YYYY or MM/DD/YYYY conversion and exact duplicate selection. A source
column must map a destination field; dates require a mapped date field and
duplicate review requires a mapped unique field. Duplicate selections must match
the canonical current duplicate group, not caller-supplied arbitrary deletions.
Optional unmapped fields cannot be edited. Invalid row selections fail replay.

If redo exists, obtain explicit consent and send `discardRedo: true`. Preview
builds active steps plus the proposed step; it leaves current history and redo
intact. There are at most100steps and4MiB of recipe JSON. A new row selection binds
to the current original, including after a portable bulk recipe was replayed on a
different source. Imported targeted recipes still require their identical source.

The reply is the existing `destination_recipe_preview`: proposed destination,
mapping, validation counts, step count and at most50original/proposed source rows.
These examples compare original values with the entire proposed recipe; they are
not an affected-row count for just the appended step. Show the proposed operation
and scope alongside them. Treat cell values as text. No file data is sent remotely.

Apply only after inspection and explicit confirmation:

```ts
{
  type: "COMMIT_DESTINATION_RECIPE",
  sessionId,
  requestId: crypto.randomUUID(),
  revision,
  previewId: preview.requestId,
  replaceCurrent: true,
}
```

This existing commit consumes the preview once, revalidates and atomically
publishes the candidate history and new revision. The candidate retains active
steps; a redo branch disappears only on successful commit. No-op steps are
permitted by the interchange contract and consume a history slot; the operator
should explain that before applying. Undo/redo, downloads, exports and explicit
session saving continue through their existing destination commands.

## UI integration checklist

- Use only the committed destination and mapping when building field choices.
  Keep parameters and consent local; do not copy original rows or recipe history
  into a new state store.
- Invalidate preview on parameter changes. Match every reply to the active
  session/request/revision; reuse the existing workbench reply handling.
- Keep append preview distinct from imported whole-recipe replacement so an
  unrelated upload consent cannot authorize a newly authored step.
- Require fresh redo-discard consent when branching; label the source format and
  stable source-record number explicitly. Focus the preview and completion text.
- Exercise keyboard/mobile/error/offline flows, exact exports, history and saved
  session replay before calling the operator feature complete.

A conflicting command invalidates the preview. Cancellation or supersession does
not advance revision. Stale identity/revision and domain errors leave the prior
source/history intact. Malformed transport messages fail the request schema and
are ignored; callers must use the typed `Request` contract.

Tests: `src/worker/destination-step.test.ts` covers all five scalar operation
forms, consent, invalid selections, stale revisions, cancellation, the101st-step
bound and source rebinding after portable replay. The real-worker browser case
in `tests/session-history-limit.spec.ts` previews/commits a100th step following
reload and rejects101st in Chromium/WebKit. Those tests do not complete the UI or
combined worst-case performance gate.

## Operator walkthrough

1. Import `fixtures/parts.csv`, confirm delimiter/header, then choose
   `fixtures/parts-recipe.json` in **Replay a custom destination recipe**. Confirm
   replacement, inspect the rules and apply the one-step recipe.
2. In **Repair custom destination values**, choose **Replace one cell**, field
   **Cost**, stable source record **2**, replacement **2.75**. Record numbers refer
   to logical source records, not physical lines or the current page.
3. Choose **Preview custom repair**. Inspect original/proposed exact strings and
   counts; this includes all active steps, not just the new repair. Choose
   **Apply proposed repair**. All three rows now satisfy the destination.
4. Undo/redo from Recipe history. After undo, a new repair requires a separate
   checkbox to discard redo. Editing scope resets that consent; preview leaves
   redo intact until apply. Optional unmapped Notes is unavailable for editing.
5. Prepare the accepted CSV and custom recipe downloads. Save the original too;
   this targeted recipe requires that identical source. Replay the downloaded
   recipe to reproduce the accepted CSV. Save on this device only with explicit
   consent, and use the existing backup/recovery controls.

Other choices are **Trim whitespace**, **Fill missing values**, **Map exact
value** (empty strings are allowed), and **Convert date format**. Only mapped
date fields appear for conversion; choose the source interpretation explicitly.
Fill changes absent, empty and whitespace-only cells; it requires nonempty text.
New cell edits preserve empty replacement strings and string identifiers. Values
are limited to 64 KiB UTF-8. At 100 active steps, undo before authoring another
repair. No automatic save or data transport is introduced.

`tests/destination-step-ui.spec.ts` exercises all five scalar operations, stable
record bounds, parameter invalidation, import/append preview isolation, keyboard
focus, redo consent, exact decimal/identifier/date exports, explicit session
reload, and downloaded recipe replay offline. Existing worker tests cover stale
replies/cancellation and the 100-step boundary.
