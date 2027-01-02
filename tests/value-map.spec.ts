import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";

test("exact value mapping revalidates keys and roundtrips through history and recipe offline", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData()) payloads.push(r.url());
  });
  await page.goto("/");
  await page.locator('input[type="file"][accept*=".csv"]').setInputFiles({
    name: "map.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "asset_id,label,category,location,inspection_date,quantity\n0007,Two  spaces,x,x,2026-02-01,1\n0001,B,x,x,2026-02-01,1",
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
  await page.locator("#repair-operation").selectOption("map-value");
  await page.locator("#repair-field").selectOption("asset_id");
  await page.locator("#repair-from").fill("0007");
  await page.locator("#repair-value").fill("0001");
  await page.getByText("Preview value mapping", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "1 cells will change.",
  );
  await page.locator("#repair-field").selectOption("label");
  await expect(
    page.getByText("Apply 1 replacements", { exact: true }),
  ).toHaveCount(0);
  await page.locator("#repair-field").selectOption("asset_id");
  await page.getByText("Preview value mapping", { exact: true }).click();
  await page.locator("#repair-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/value-map-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#repair-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/value-map-${browserName}-mobile.png`,
  });
  await page.locator('[aria-labelledby="repair-heading"]').screenshot({
    path: `test-results/value-map-${browserName}-mobile-controls.png`,
  });
  await page
    .locator("#preview-heading")
    .evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({
    path: `test-results/value-map-${browserName}-mobile-preview.png`,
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
  ).toContainText("Two  spaces");
  await page.getByText("Prepare recipe download", { exact: true }).click();
  const downloaded = page.waitForEvent("download");
  await page.getByText("Download recipe JSON", { exact: true }).click();
  const recipe = await readFile((await (await downloaded).path())!, "utf8");
  expect(JSON.parse(recipe).steps).toEqual([
    { operation: "map-value", column: 0, from: "0007", to: "0001" },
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
  await page.getByLabel("Choose recipe JSON", { exact: true }).setInputFiles({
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
  await page.locator("#repair-from").fill("x");
  await page.locator("#repair-value").fill("");
  await page.getByText("Preview value mapping", { exact: true }).click();
  await expect(
    page
      .locator('[aria-label="Repair preview examples"]')
      .getByText("(empty)", { exact: true }),
  ).toHaveCount(2);
  await page.locator("#repair-from").fill("X");
  await expect(
    page.getByText("Apply 2 replacements", { exact: true }),
  ).toHaveCount(0);
  await page.getByText("Preview value mapping", { exact: true }).click();
  await expect(
    page.getByText("Apply 0 replacements", { exact: true }),
  ).toBeDisabled();
  expect(payloads).toEqual([]);
});

test("an oversized UTF-8 match reports an error and leaves the workbench usable", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await page.getByText("Try inventory sample", { exact: true }).click();
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
    .check();
  await page.getByText("Import source preview", { exact: true }).click();
  await page
    .locator("label")
    .filter({ hasText: "I confirm all inventory" })
    .locator("input")
    .check();
  await page.getByText("Check inventory values", { exact: true }).click();
  await expect(page.locator("#repair-operation")).toBeVisible();
  await page.context().setOffline(true);
  await page.locator("#repair-operation").selectOption("map-value");
  await page.locator("#repair-from").fill("秘".repeat(22000));
  await page.locator("#repair-value").fill("Replacement");
  await page.getByText("Preview value mapping", { exact: true }).click();
  const error = page.locator('[role="alert"]');
  await expect(error).toContainText("64 KiB UTF-8");
  await expect(error).toBeFocused();
  await expect(
    page.getByText("Preview value mapping", { exact: true }),
  ).toBeEnabled();
  await page.screenshot({
    path: `test-results/request-error-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await error.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/request-error-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.locator("#repair-from").fill("");
  await page.getByText("Preview value mapping", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "1 cells will change",
  );
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "3 rows still need attention",
  );
  const table = page.locator('[aria-label="Scrollable source table"]');
  await expect(table).not.toContainText("Replacement");
  await expect(table.getByText("000123", { exact: true })).toHaveCount(2);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});
