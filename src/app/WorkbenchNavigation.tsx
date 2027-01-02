import styles from "./workbench.module.css";

// Operators jump between inspection, repairs and receipts using native links.
// Existing paper/ink, underlined blue text and a wrapping 4px-grid list keep the table primary.
export function WorkbenchNavigation({
  hasSource,
  mode,
  canRestart,
}: {
  hasSource: boolean;
  mode: "inventory" | "custom" | null;
  canRestart: boolean;
}) {
  const sections = [
    ["import-heading", "Source settings"],
    ...(hasSource
      ? [
          ["source-heading", "Original rows"],
          ["destination-heading", "Destination schema"],
          ["custom-recipe-heading", "Custom recipe replay"],
          ...(mode !== "custom"
            ? [["mapping-heading", "Inventory mapping"]]
            : []),
        ]
      : []),
    ...(mode
      ? [
          [mode === "custom" ? "customs-heading" : "issues-heading", "Issues"],
          ["history-heading", "History"],
          [
            mode === "custom" ? "custom-step-heading" : "repair-heading",
            "Repairs",
          ],
          [
            mode === "custom"
              ? "custom-duplicates-heading"
              : "duplicates-heading",
            "Duplicates",
          ],
          ["export-heading", "Export"],
          ...(mode === "inventory"
            ? [["recipe-heading", "Inventory recipe"]]
            : []),
        ]
      : []),
    ...(canRestart ? [["worker-recovery-heading", "Processing recovery"]] : []),
    ["saved-session-heading", "Saved session"],
    ["diagnostics-heading", "Diagnostics"],
  ];
  return (
    <nav id="workbench-sections" aria-label="Workbench sections" tabIndex={-1}>
      <p className={styles.eyebrow}>Jump to a workbench section</p>
      <ul className={styles.sectionLinks}>
        {sections.map(([id, label]) => (
          <li key={id}>
            <a href={`#${id}`}>{label}</a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
