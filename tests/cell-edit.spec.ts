import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";

test("manual cell edit preserves other matching values and roundtrips history and recipe offline", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (r) => {
    if (r.postData()) payloads.push(r.url());
  });
  await page.goto("/");
  await page.locator('input[type="file"][accept*=".csv"]').setInputFiles({
    name: "map.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      'asset_id,label,category,location,inspection_date,quantity\n0007,"Two\nspaces",x,x,2026-02-01,1\n0001,B,x,x,2026-02-01,1',
    ),
  });
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
    .check();
  await page.getByText("Import source preview", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "2 source rows ready",
  );
  await page
    .locator("label")
    .filter({ hasText: "I confirm all inventory" })
    .locator("input")
    .check();
  await page.getByText("Check inventory values", { exact: true }).click();
  await expect(page.locator("#repair-operation")).toBeVisible();
  await page.context().setOffline(true);
  await page.locator("#repair-operation").selectOption("set-cell");
  await page.locator("#repair-field").selectOption("asset_id");
  await page.locator("#repair-record").fill("1");
  await page.locator("#repair-value").fill("界".repeat(22000));
  expect(
    await page
      .locator("#repair-value")
      .evaluate((el: HTMLInputElement) => el.checkValidity()),
  ).toBe(false);
  await page.locator("#repair-operation").selectOption("trim");
  await page.locator("#repair-operation").selectOption("set-cell");
  expect(
    await page
      .locator("#repair-value")
      .evaluate((el: HTMLInputElement) => el.checkValidity()),
  ).toBe(false);
  await page.locator("#repair-value").fill("0001");
  expect(
    await page
      .locator("#repair-value")
      .evaluate((el: HTMLInputElement) => el.checkValidity()),
  ).toBe(true);
  await page.getByText("Preview cell edit", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "1 cells will change.",
  );
  await page.locator("#repair-field").selectOption("label");
  await expect(
    page.getByText("Apply 1 replacements", { exact: true }),
  ).toHaveCount(0);
  await page.locator("#repair-field").selectOption("asset_id");
  await page.getByText("Preview cell edit", { exact: true }).click();
  await page.locator("#repair-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/cell-edit-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#repair-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/cell-edit-${browserName}-mobile.png`,
  });
  await page.locator('[aria-labelledby="repair-heading"]').screenshot({
    path: `test-results/cell-edit-${browserName}-mobile-controls.png`,
  });
  await page
    .locator("#preview-heading")
    .evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({
    path: `test-results/cell-edit-${browserName}-mobile-preview.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByText("Apply 1 replacements", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[role="status"]')).toContainText("2 rows");
  await expect(page.locator("#repair-heading")).toBeFocused();
  await expect(
    page.locator('[aria-label="Scrollable source table"]'),
  ).toContainText("Two spaces");
  await page.getByText("Prepare recipe download", { exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByText("Download recipe JSON", { exact: true }).click();
  const recipe = await readFile((await (await downloaded).path())!, "utf8");
  expect(JSON.parse(recipe).steps).toEqual([
    { operation: "set-cell", column: 0, rowId: "row:1", value: "0001" },
  ]);
  await page.getByText("Undo last step", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "0 active steps; 1 redo steps. 0 rows",
  );
  await page.getByText("Redo next step", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText("2 rows");
  await page.getByText("Undo last step", { exact: true }).click();
  await page
    .locator("label")
    .filter({ hasText: "I confirm the next applied repair discards" })
    .locator("input")
    .check();
  await page
    .locator('input[type="file"][accept=".json,application/json"]')
    .setInputFiles({
      name: "map-recipe.json",
      mimeType: "application/json",
      buffer: Buffer.from(recipe),
    });
  await page
    .locator("label")
    .filter({ hasText: "I understand this replaces" })
    .locator("input")
    .check();
  await page.getByText("Preview recipe replacement", { exact: true }).click();
  await page.getByText("Replace with 1 recipe steps", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText("2 rows");
  await page
    .locator("label")
    .filter({ hasText: "Export accepted rows" })
    .locator("input")
    .check();
  await page.getByText("Prepare export for review", { exact: true }).click();
  await expect(
    page.locator('[aria-labelledby="receipt-heading"]'),
  ).toContainText("2 source rows = 0 accepted + 2 rejected");
  const reportEvent = page.waitForEvent("download");
  await page
    .getByText("Download rejected report (2 rows)", { exact: true })
    .click();
  const report = await readFile((await (await reportEvent).path())!, "utf8");
  expect(report).toContain("DUPLICATE_ID");
  expect(report).toContain("0007");
  await page.locator("#repair-field").selectOption("category");
  await page.locator("#repair-value").fill("");
  await page.getByText("Preview cell edit", { exact: true }).click();
  await expect(
    page
      .locator('[aria-label="Repair preview examples"]')
      .getByText("(empty)", { exact: true }),
  ).toHaveCount(1);
  await page.locator("#repair-record").fill("2");
  await expect(
    page.getByText("Apply 1 replacements", { exact: true }),
  ).toHaveCount(0);
  await page.getByText("Preview cell edit", { exact: true }).click();
  await expect(
    page.locator('[aria-label="Repair preview examples"] tbody'),
  ).toContainText("2");
  await expect(
    page.locator('[aria-label="Repair preview examples"] tbody tr'),
  ).toContainText("4");
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "Repair applied. 2 rows",
  );
  await page.getByText("Prepare recipe download", { exact: true }).click();
  const editedDownload = page.waitForEvent("download");
  await page.getByText("Download recipe JSON", { exact: true }).click();
  const editedRecipe = JSON.parse(
    await readFile((await (await editedDownload).path())!, "utf8"),
  );
  expect(editedRecipe.steps[1]).toEqual({
    operation: "set-cell",
    column: 2,
    rowId: "row:2",
    value: "",
  });
  expect(payloads).toEqual([]);
  expect(errors).toEqual([]);
});
