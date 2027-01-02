import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import os from "node:os";
import Papa from "papaparse";

test("repair and replay 100k inventory rows through the actual offline workbench", async ({
  page,
  browserName,
}, testInfo) => {
  test.setTimeout(240_000);
  const fixture = Papa.parse<string[]>(
    await readFile("fixtures/inventory.csv", "utf8"),
    { skipEmptyLines: true },
  ).data;
  const headers = [
    ...fixture[0]!,
    ...Array.from({ length: 14 }, (_, i) => `extra_${i}`),
  ];
  const originals = Array.from({ length: 100_000 }, (_, i) => [
    ...(i < 5
      ? fixture[i + 1]!
      : [`000extra${i}`, "Label", "equipment", "Store", "2026-11-01", "1"]),
    ...Array<string>(14).fill("value"),
  ]);
  const buffer = Buffer.from(Papa.unparse([headers, ...originals]));
  const timings: Record<string, number> = {};
  const errors: string[] = [];
  const requests: string[] = [];
  let localBlobReads = 0;
  page.on("pageerror", (error) => errors.push(error.name));
  page.on("request", (request) => {
    const localBlob = request.url().startsWith("blob:http://127.0.0.1:4171/");
    if (localBlob) localBlobReads++;
    if (
      request.postData() ||
      !["GET", "HEAD"].includes(request.method()) ||
      (!request.url().startsWith("http://127.0.0.1:4171/") && !localBlob)
    )
      requests.push(request.url());
  });
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const status = page.getByRole("status");
  async function time<T>(name: string, operation: () => Promise<T>) {
    const start = performance.now();
    const result = await operation();
    timings[name] = performance.now() - start;
    return result;
  }
  async function importSource(replacing = false) {
    await page.getByLabel("Choose CSV", { exact: true }).setInputFiles({
      name: "inventory-100k.csv",
      mimeType: "text/csv",
      buffer,
    });
    await page
      .getByRole("checkbox", { name: "I confirm the delimiter" })
      .check();
    if (replacing)
      await page
        .getByRole("checkbox", { name: "I understand importing replaces" })
        .check();
    await button("Import source preview").click();
    await expect(status).toContainText("100,000 source rows ready", {
      timeout: 30_000,
    });
    await expect(
      page.locator('[aria-label="Scrollable source table"] tbody tr'),
    ).toHaveCount(50);
    await page
      .getByRole("checkbox", { name: "I confirm all inventory" })
      .check();
    await button("Check inventory values").click();
    await expect(status).toContainText("4 rows need attention", {
      timeout: 30_000,
    });
  }
  async function exportCsv() {
    await page.getByRole("checkbox", { name: "Export accepted rows" }).check();
    await button("Prepare export for review").click();
    await expect(page.locator("#receipt-heading")).toBeFocused({
      timeout: 30_000,
    });
    await expect(
      page.locator('[aria-labelledby="receipt-heading"]'),
    ).toContainText("100000 source rows = 99999 accepted + 1 rejected");
    const event = page.waitForEvent("download");
    await page.getByRole("link", { name: "Download accepted CSV" }).click();
    return readFile((await (await event).path())!, "utf8");
  }
  await page.goto("/");
  await time("firstImportAndValidationMs", importSource);
  await page.context().setOffline(true);
  await button("Browse matching issues").click();
  await expect(
    page.locator('[aria-label="All inventory issues"] tbody tr'),
  ).toHaveCount(4, { timeout: 30_000 });
  await time("fillPreviewAndApplyMs", async () => {
    await page.locator("#repair-value").fill("Spare stool");
    await button("Preview replacement").click();
    await button("Apply 1 replacements").click();
    await expect(status).toContainText("Repair applied. 3 rows", {
      timeout: 30_000,
    });
  });
  await time("datePreviewAndApplyMs", async () => {
    await page
      .getByRole("combobox", { name: "Repair operation" })
      .selectOption("date");
    await button("Preview date conversion").click();
    await button("Apply 1 replacements").click();
    await expect(status).toContainText("Repair applied. 2 rows", {
      timeout: 30_000,
    });
  });
  await time("duplicateReviewAndApplyMs", async () => {
    await button("Review duplicate rows").click();
    await button("Preview retaining line 2").click();
    await button("Retain line 2 and exclude 1 row").click();
    await expect(status).toContainText("Repair applied. 1 rows", {
      timeout: 30_000,
    });
  });
  await time("undoRedoMs", async () => {
    await button("Undo last step").click();
    await expect(status).toContainText("2 active steps; 1 redo steps", {
      timeout: 30_000,
    });
    await button("Redo next step").click();
    await expect(status).toContainText("3 active steps; 0 redo steps", {
      timeout: 30_000,
    });
  });
  await page.getByRole("checkbox", { name: "Export accepted rows" }).check();
  await button("Prepare export for review").click();
  await time("cancelExportUiMs", async () => {
    await button("Cancel processing").click();
    await expect(status).toContainText("Processing cancelled");
  });
  await expect(
    page.getByRole("link", { name: "Download accepted CSV" }),
  ).toHaveCount(0);
  const csv = await time("firstReviewedExportDownloadMs", exportCsv);
  const clean = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data;
  expect(clean[0]).toEqual([
    "asset_id",
    "label",
    "category",
    "location",
    "inspection_date",
    "quantity",
  ]);
  const expected = originals
    .filter((_, index) => index !== 3)
    .map((row, index) => {
      const cells = row.slice(0, 6);
      if (index === 1) cells[4] = "2026-02-01";
      if (index === 2) cells[1] = "Spare stool";
      if (index === 3) cells[1] = "'" + cells[1];
      return cells;
    });
  expect(clean.slice(1)).toEqual(expected);
  const rejectedEvent = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download rejected report" }).click();
  const rejected = Papa.parse<string[]>(
    await readFile((await (await rejectedEvent).path())!, "utf8"),
    { skipEmptyLines: true },
  ).data;
  expect(rejected).toHaveLength(2);
  expect(rejected[1]![0]).toBe("row:4");
  expect(rejected[1]![2]).toContain("DUPLICATE_EXCLUDED");
  expect(JSON.parse(rejected[1]![3]!)).toEqual(originals[3]);
  const receiptEvent = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download receipt JSON" }).click();
  const receipt = JSON.parse(
    await readFile((await (await receiptEvent).path())!, "utf8"),
  );
  expect(receipt).toMatchObject({
    total: 100_000,
    accepted: 99_999,
    rejected: 1,
    excluded: 1,
    escapedCells: 1,
  });
  await button("Prepare recipe download").click();
  const recipeEvent = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download recipe JSON", exact: true })
    .click();
  const recipe = await readFile((await (await recipeEvent).path())!);
  expect(JSON.parse(recipe.toString()).steps).toHaveLength(3);
  await time("offlineReimportAndValidationMs", () => importSource(true));
  await page.getByLabel("Choose recipe JSON", { exact: true }).setInputFiles({
    name: "replay.json",
    mimeType: "application/json",
    buffer: recipe,
  });
  await page
    .getByRole("checkbox", { name: "I understand this replaces" })
    .check();
  await time("recipePreviewAndApplyMs", async () => {
    await button("Preview recipe replacement").click();
    await button("Replace with 3 recipe steps").click();
    await expect(status).toContainText("Repair applied. 1 rows", {
      timeout: 30_000,
    });
  });
  expect(await time("replayedReviewedExportDownloadMs", exportCsv)).toBe(csv);
  const original = page.locator('[aria-label="Scrollable source table"]');
  await expect(original.locator("tbody tr")).toHaveCount(50);
  await expect(
    original.getByRole("cell", { name: "000123", exact: true }),
  ).toHaveCount(2);
  await expect(original).toContainText("01/02/2026");
  await expect(original).not.toContainText("Spare stool");
  expect(
    await page.evaluate(async () => (await indexedDB.databases()).length),
  ).toBe(0);
  await page.locator("#receipt-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `performance-results/workbench-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#receipt-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `performance-results/workbench-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
  expect(requests).toEqual([]);
  await testInfo.attach("workbench-envelope.json", {
    contentType: "application/json",
    body: JSON.stringify(
      {
        recordedAt: new Date().toISOString(),
        revision: execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim(),
        uncommittedProgramFiles: execFileSync(
          "git",
          ["diff", "--name-only", "--", "src"],
          { encoding: "utf8" },
        )
          .trim()
          .split("\n")
          .filter(Boolean),
        environment: {
          platform: os.platform(),
          release: os.release(),
          cpu: os.cpus()[0]?.model,
          totalMemory: os.totalmem(),
          node: process.version,
          browserName,
          userAgent: await page.evaluate(() => navigator.userAgent),
        },
        method:
          "One actual UI journey per engine; Node-generated synthetic file before timing; Playwright action/assert/download wall times, including scroll/automation overhead; no isolated RSS, long-task or field timing claim.",
        sample: {
          rows: 100_000,
          columns: 20,
          bytes: buffer.byteLength,
          mountedSourceRows: 50,
          accepted: 99_999,
          rejected: 1,
          allAcceptedCellsExact: true,
          rejectedOriginalExact: true,
          replayedCsvByteIdentical: true,
          noPersistence: true,
          localBlobReads,
          timings,
        },
      },
      null,
      2,
    ),
  });
});
