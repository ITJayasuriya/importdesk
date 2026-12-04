import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

test("operator reverses repairs offline and explicitly discards redo without changing the original", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
  const undo = page.getByRole("button", { name: "Undo last step" });
  const redo = page.getByRole("button", { name: "Redo next step" });
  const history = page.getByRole("heading", {
    name: "Recipe history",
    exact: true,
  });
  await expect(undo).toBeDisabled();
  await expect(redo).toBeDisabled();
  await page.context().setOffline(true);
  const replacement = page.getByRole("textbox", {
    name: "Replacement value",
    exact: true,
  });
  await replacement.fill("Spare stool");
  await page.getByRole("button", { name: "Preview replacement" }).click();
  await page.getByRole("button", { name: "Apply 1 replacements" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 3 rows",
  );
  await undo.focus();
  await page.keyboard.press("Enter");
  await expect(history).toBeFocused();
  await expect(page.getByRole("status")).toContainText(
    "0 active steps; 1 redo steps. 4 rows",
  );
  await expect(undo).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Preview replacement" }),
  ).toBeDisabled();
  // The backup recipe must omit undone work.
  await page.getByRole("button", { name: "Prepare recipe download" }).click();
  const event = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download recipe JSON" }).click();
  const recipe = JSON.parse(
    await readFile((await (await event).path())!, "utf8"),
  );
  expect(recipe.steps).toEqual([]);
  recipe.steps = [{ column: 1, value: "Imported label" }];
  await page
    .locator('input[type="file"][accept=".json,application/json"]')
    .setInputFiles({
      name: "branch.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(recipe)),
    });
  await page
    .getByRole("checkbox", { name: "I understand this replaces" })
    .check();
  await page
    .getByRole("button", { name: "Preview recipe replacement" })
    .click();
  const replace = page.getByRole("button", {
    name: "Replace with 1 recipe steps",
  });
  await expect(replace).toBeDisabled();
  const discard = page.getByRole("checkbox", {
    name: "I confirm the next applied repair discards",
  });
  await discard.check();
  await expect(replace).toBeEnabled();
  await discard.uncheck();
  await expect(replace).toBeDisabled();
  await redo.focus();
  await page.keyboard.press("Enter");
  await expect(history).toBeFocused();
  await expect(page.getByRole("status")).toContainText(
    "1 active steps; 0 redo steps. 3 rows",
  );
  await undo.click();
  await expect(page.getByRole("status")).toContainText(
    "0 active steps; 1 redo steps",
  );
  const consent = page.getByRole("checkbox", {
    name: "I confirm the next applied repair discards",
  });
  await consent.check();
  await replacement.fill("Replacement B");
  await page.getByRole("button", { name: "Preview replacement" }).click();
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
  await page.getByRole("button", { name: "Apply 1 replacements" }).click();
  await expect(page.getByRole("status")).toContainText(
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
    page.getByRole("button", { name: "Preview replacement" }),
  ).toBeDisabled();
  expect(payloads).toEqual([]);
});
