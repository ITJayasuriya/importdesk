# Browse every inventory issue

After confirming mappings and checking inventory values, use **Browse every
inventory issue** below the validation summary. The summary retains a quick
sample; the browser reaches every issue, including those beyond its 50 examples.

1. Choose a destination and/or reason, or leave both at All. Choose **Browse
   matching issues**. Reason counts describe the whole current inventory;
   matching-issue totals describe the selected intersection.
2. Use **Next issue page** and **Previous issue page**. Each page holds at most
   50 issues in stable source order. A row with two failing fields contributes
   two issues. Page completion is announced and focus moves to the issue heading.
3. Compare **Original value** with **Current value**. Empty and missing are
   distinct; whitespace is preserved. `row:101` means logical source record101,
   even when quoted newlines make its physical source line202.
4. To correct a specific value, use **Edit one cell** in the mapped-value repair
   controls. Select its destination, enter the record number (101 for `row:101`),
   and preview the exact replacement before applying it. The original stays
   unchanged. A repair may leave a different issue on that cell; browse again
   to see its current value alongside the original.
5. Applying, undoing, redoing, changing mappings or replacing the source clears
   old issue pages. Changing filters also clears the previous page. Browse again
   after confirming the current mapping. Download/replay the existing recipe to
   preserve repairs; issue filters do not change a recipe or export selection.

Explicit duplicate exclusions appear as DUPLICATE_EXCLUDED and stay in the
rejected report. Browsing does not delete, repair or export anything. All scans
run locally in the same cancellable worker. This adds bounded navigation, not a
new scale claim: the measured100k×20 browser performance gate is still pending.
