import { useEffect, useRef, useState } from "react";
import {
  diagnosticReport,
  type DiagnosticErrorCode,
} from "../../domain/diagnostics";
import styles from "../../app/workbench.module.css";

export function DiagnosticDownload({ code }: { code: DiagnosticErrorCode }) {
  const [report, setReport] = useState<{ text: string; url: string } | null>(
    null,
  );
  const previewFocus = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (report) previewFocus.current?.focus();
    return () => {
      if (report) URL.revokeObjectURL(report.url);
    };
  }, [report]);
  return (
    <section
      className={`${styles.panel} ${styles.exportReview}`}
      aria-labelledby="diagnostics-heading"
    >
      <h2 id="diagnostics-heading" tabIndex={-1}>
        Local diagnostics
      </h2>
      <p>
        Prepare a report to inspect before sharing with a bug report. It
        contains application versions, limits, browser capability flags and the
        current processing error code. It excludes filenames, headers, cells,
        rules, recipes and error messages. Nothing is sent or saved
        automatically.
      </p>
      <button
        onClick={() => {
          const text =
            JSON.stringify(
              diagnosticReport({
                buildRevision: __BUILD_REVISION__,
                errorCode: code,
                capabilities: {
                  worker: typeof Worker !== "undefined",
                  indexedDB: typeof indexedDB !== "undefined",
                  webLocks: typeof navigator.locks !== "undefined",
                  secureContext: isSecureContext,
                },
              }),
              null,
              2,
            ) + "\n";
          setReport({
            text,
            url: URL.createObjectURL(
              new Blob([text], { type: "application/json" }),
            ),
          });
        }}
      >
        Prepare diagnostic report
      </button>
      {report && (
        <>
          <h3 tabIndex={-1} ref={previewFocus}>
            Inspect diagnostic JSON
          </h3>
          <pre className={styles.diagnosticJson}>{report.text}</pre>
          <a href={report.url} download="importdesk-diagnostics-v1.json">
            Download diagnostic JSON
          </a>
        </>
      )}
    </section>
  );
}
