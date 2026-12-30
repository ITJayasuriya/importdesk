import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";

test("built worker, export and opt-in storage work with the shipped restrictive policy", async ({
  page,
}) => {
  const headersFile = await readFile(
    new URL("../dist/_headers", import.meta.url),
    "utf8",
  );
  expect(headersFile.startsWith("/*\n")).toBe(true);
  const headers = Object.fromEntries(
    headersFile
      .split("\n\n")[0]!
      .split("\n")
      .slice(1)
      .map((line) => {
        const separator = line.indexOf(":");
        expect(separator).toBeGreaterThan(0);
        return [
          line.slice(0, separator).trim().toLowerCase(),
          line.slice(separator + 1).trim(),
        ];
      }),
  );
  // Vite preview does not apply Pages _headers; emulate exactly the global block.
  await page.context().route("http://127.0.0.1:43171/**", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), ...headers },
    });
  });
  const violations: {
    directive: string;
    source: string;
    line: number;
    sample: string;
  }[] = [];
  await page.exposeFunction(
    "recordPolicyViolation",
    (violation: (typeof violations)[number]) => {
      violations.push(violation);
    },
  );
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      void (
        window as unknown as {
          recordPolicyViolation: (violation: {
            directive: string;
            source: string;
            line: number;
            sample: string;
          }) => Promise<void>;
        }
      ).recordPolicyViolation({
        directive: event.effectiveDirective,
        source: event.sourceFile,
        line: event.lineNumber,
        sample: event.sample,
      });
    });
  });
  const payloads: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.postData()) payloads.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
  await page.getByRole("checkbox", { name: "Export accepted rows" }).check();
  await page.getByRole("button", { name: "Prepare export for review" }).click();
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download accepted CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain('"000126"');
  expect(csv).toContain("'=HYPERLINK");
  await page
    .getByRole("button", { name: "Prepare diagnostic report", exact: true })
    .click();
  const diagnosticDownload = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download diagnostic JSON", exact: true })
    .click();
  const diagnostic = JSON.parse(
    await readFile((await (await diagnosticDownload).path())!, "utf8"),
  );
  expect(diagnostic).toMatchObject({
    version: 1,
    application: "ImportDesk",
    errorCode: "NONE",
  });
  expect(JSON.stringify(diagnostic)).not.toContain("asset_id");
  await page.getByRole("checkbox", { name: "I allow saving" }).check();
  await page.getByRole("button", { name: "Prepare session save" }).click();
  await page.getByRole("button", { name: "Save prepared session" }).click();
  await expect(
    page.getByText("Save completed.", { exact: false }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  const replaceSource = page.getByRole("checkbox", {
    name: "I understand importing replaces",
  });
  const reimport = page.getByRole("button", { name: "Import source preview" });
  await expect(reimport).toBeDisabled();
  await replaceSource.check();
  await reimport.click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await expect(replaceSource).not.toBeChecked();
  await page.reload();
  await page.getByRole("button", { name: "Inspect saved session" }).click();
  await expect(
    page.getByText("Saved copy validated.", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("checkbox", { name: "I confirm replacing the open workbench" })
    .check();
  await page.getByRole("button", { name: "Reopen saved session" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Saved session reopened: 5 rows",
  );
  await page.getByRole("checkbox", { name: "I understand restarting" }).check();
  await page
    .getByRole("button", { name: "Restart processing", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Local processing restarted",
  );
  await expect(page.locator("#source-heading")).toHaveCount(0);
  await page.getByRole("button", { name: "Inspect saved session" }).click();
  await expect(
    page.getByText("Saved copy validated.", { exact: false }),
  ).toBeVisible();
  await page
    .getByRole("checkbox", { name: "I confirm replacing the open workbench" })
    .check();
  await page.getByRole("button", { name: "Reopen saved session" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Saved session reopened: 5 rows",
  );
  await page
    .getByRole("checkbox", { name: "I confirm deleting the saved copy" })
    .check();
  await page.getByRole("button", { name: "Delete saved session" }).click();
  await expect(
    page.getByText("Saved copy deleted.", { exact: false }),
  ).toBeVisible();
  expect(violations).toEqual([]);
  expect(errors).toEqual([]);
  expect(payloads).toEqual([]);

  const blocked = await page.evaluate(async () => {
    let fetchBlocked = false;
    try {
      await fetch("/forbidden-payload", {
        method: "POST",
        body: "synthetic-policy-probe",
      });
    } catch {
      fetchBlocked = true;
    }
    const inline = document.createElement("script");
    inline.textContent = "window.inlinePolicyProbe = true";
    document.body.append(inline);
    const blob = URL.createObjectURL(
      new Blob(["postMessage('unexpected')"], { type: "text/javascript" }),
    );
    let blobWorkerBlocked;
    try {
      blobWorkerBlocked = await new Promise<boolean>((resolve) => {
        try {
          const worker = new Worker(blob);
          const timer = setTimeout(() => {
            worker.terminate();
            resolve(false);
          }, 3000);
          worker.onerror = (event) => {
            event.preventDefault();
            clearTimeout(timer);
            worker.terminate();
            resolve(true);
          };
          worker.onmessage = () => {
            clearTimeout(timer);
            worker.terminate();
            resolve(false);
          };
        } catch {
          resolve(true);
        }
      });
    } finally {
      URL.revokeObjectURL(blob);
    }
    return {
      fetchBlocked,
      blobWorkerBlocked,
      inlineRan: "inlinePolicyProbe" in window,
    };
  });
  expect(blocked).toEqual({
    fetchBlocked: true,
    blobWorkerBlocked: true,
    inlineRan: false,
  });
  await expect
    .poll(() => violations.map(({ directive }) => directive))
    .toEqual(
      expect.arrayContaining(["connect-src", "script-src-elem", "worker-src"]),
    );
});
