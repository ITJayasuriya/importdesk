import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

test("operator reverses repairs offline and explicitly discards redo without changing the original", async ({
  page,
  browserName,
}) => {
  // Firefox1572 crashes when axe and isolated selectors both read ARIA reflection.
  // Keep native/text locators here until upgrading to a fixed Playwright browser.
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  await page.goto("/");
  await page.getByText("Try inventory sample", { exact: true }).click();
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
    .check();
  await page.getByText("Import source preview", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "5 source rows ready",
  );
  await page
    .locator("label")
    .filter({ hasText: "I confirm all inventory" })
    .locator("input")
    .check();
  await page.getByText("Check inventory values", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "4 rows need attention",
  );
  const undo = page.getByText("Undo last step", { exact: true });
  const redo = page.getByText("Redo next step", { exact: true });
  const history = page.locator("#history-heading");
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await page.context().setOffline(true);
  const replacement = page.locator("#repair-value");
  await replacement.fill("Spare stool");
  await page.getByText("Preview replacement", { exact: true }).click();
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "Repair applied. 3 rows",
  );
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(history).toBeFocused();
  await expect(page.locator('[role="status"]')).toContainText(
    "0 active steps; 1 redo steps. 4 rows",
  );
  await expect(undo).toBeDisabled();
  await expect(
    page.getByText("Preview replacement", { exact: true }),
  ).toBeDisabled();
  // The backup recipe must omit undone work.
  await page.getByText("Prepare recipe download", { exact: true }).click();
  const event = page.waitForEvent("download");
  await page.getByText("Download recipe JSON", { exact: true }).click();
  const recipe = JSON.parse(
    await readFile((await (await event).path())!, "utf8"),
  );
  expect(recipe.steps).toEqual([]);
  recipe.steps = [{ column: 1, value: "Imported label" }];
  await page.getByLabel("Choose recipe JSON", { exact: true }).setInputFiles({
    name: "branch.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(recipe)),
  });
  await page
    .locator("label")
    .filter({ hasText: "I understand this replaces" })
    .locator("input")
    .check();
  await page.getByText("Preview recipe replacement", { exact: true }).click();
  const replace = page.getByText("Replace with 1 recipe steps", {
    exact: true,
  });
  await expect(replace).toBeDisabled();
  const discard = page
    .locator("label")
    .filter({ hasText: "I confirm the next applied repair discards" })
    .locator("input");
  await discard.check();
  await expect(replace).toBeEnabled();
  await discard.uncheck();
  await expect(replace).toBeDisabled();
  await redo.focus();
  await page.keyboard.press("Enter");
  await expect(history).toBeFocused();
  await expect(page.locator('[role="status"]')).toContainText(
    "1 active steps; 0 redo steps. 3 rows",
  );
  await expect(history).toBeFocused();
  await undo.click();
  await expect(page.locator('[role="status"]')).toContainText(
    "0 active steps; 1 redo steps",
  );
  const consent = page
    .locator("label")
    .filter({ hasText: "I confirm the next applied repair discards" })
    .locator("input");
  await consent.check();
  await replacement.fill("Replacement B");
  await page.getByText("Preview replacement", { exact: true }).click();
  await history.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/history-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await history.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/history-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "Repair applied. 3 rows",
  );
  await expect(redo).toBeDisabled();
  await expect(consent).toHaveCount(0);
  await expect(
    page.locator('[aria-label="Scrollable source table"]'),
  ).not.toContainText("Replacement B");
  // A fresh undo requires new consent; checking the old revision never carries over.
  await undo.click();
  await expect(consent).not.toBeChecked();
  await expect(
    page.getByText("Preview replacement", { exact: true }),
  ).toBeDisabled();
  expect(payloads).toEqual([]);
});
