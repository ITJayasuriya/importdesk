# Edit one mapped cell

Use **Edit one cell** in **Repair mapped values** after confirming the inventory
mapping and checking values. Choose a destination field, the **Source record
number** shown in the original source table, and an exact replacement string.
A record number is the logical CSV record, starting at 1 after the header. It is
not the physical source line: quoted newlines can make those numbers differ.

Choose **Preview cell edit**. Inspect the record, physical source line, current
value and proposed value before applying. Only that record and mapped field
change, even when other records contain the same string. Empty replacements
clear a cell; leading zeroes, spaces and punctuation are preserved. The preview
omits unchanged cells. Applying revalidates all inventory rules, including global
unique keys; an edit may introduce blocking issues rather than fix them.

Original source cells remain readable above. Use Recipe history to undo/redo.
Changing the record, field, replacement or operation invalidates the preview.
After undo, explicitly confirm discarding redo steps before a new edit. A record
excluded by duplicate review must be restored by undo before a manual edit.

Downloaded recipes encode this as `set-cell` with a stable `rowId`, source column
and exact value. Because row IDs are source positions, these recipes require an
identical original source digest on replay. For a different monthly file, repeat
targeted review; bulk fill/trim/value-map/date operations remain reusable across
files with identical ordered headers. Recipes contain values and are sensitive
local downloads. No cell data is transmitted or saved automatically.

Try with the inventory sample: check values, choose **Edit one cell**, field
**Label**, record **3**, replacement **Spare stool**. Preview shows physical line
4, missing label to Spare stool. Apply, undo, redo, and download the recipe. The
source table still shows the original empty label. Remaining date and duplicate
issues still need explicit repair; see recipes.md for the full sample journey.
