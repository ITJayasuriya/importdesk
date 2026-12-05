import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("mapped trimming previews exact keys, invalidates edits and preserves originals through undo offline", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData()) payloads.push(r.url());
  });
  await page.goto("/");
  await page.locator('input[type="file"][accept*=".csv"]').setInputFiles({
    name: "trim.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "asset_id,label,category,location,inspection_date,quantity\n 0001 ,Two  spaces,x,x,2026-02-01,1\n0001,B,x,x,2026-02-01,1",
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
  await page.locator("#repair-operation").selectOption("trim");
  await page.locator("#repair-field").selectOption("asset_id");
  await page.getByText("Preview trimming", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "1 cells will change.",
  );
  await page.locator("#repair-field").selectOption("label");
  await expect(
    page.getByText("Apply 1 replacements", { exact: true }),
  ).toHaveCount(0);
  await page.locator("#repair-field").selectOption("asset_id");
  await page.getByText("Preview trimming", { exact: true }).click();
  await page.locator("#repair-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/trim-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#repair-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/trim-${browserName}-mobile.png`,
  });
  await page
    .locator("#preview-heading")
    .evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.screenshot({
    path: `test-results/trim-${browserName}-mobile-preview.png`,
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
  await page.getByText("Undo last step", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "0 active steps; 1 redo steps. 0 rows",
  );
  expect(payloads).toEqual([]);
});
