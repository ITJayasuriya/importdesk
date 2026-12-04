import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("keyboard repair previews exact values offline and retains originals across revisions", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
  await page.context().setOffline(true);
  await page
    .getByRole("textbox", { name: "Replacement value", exact: true })
    .fill("Spare stool");
  await page.getByRole("button", { name: "Preview replacement" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText("1 cells will change");
  const preview = page.locator('[aria-label="Repair preview examples"]');
  await expect(
    preview.getByRole("cell", { name: "(empty)", exact: true }),
  ).toBeVisible();
  await expect(
    preview.getByRole("cell", { name: "Spare stool", exact: true }),
  ).toBeVisible();
  // Editing a preview requires another preview before mutation.
  await page
    .getByRole("textbox", { name: "Replacement value", exact: true })
    .fill("Replacement stool");
  await expect(
    page.getByRole("button", { name: "Apply 1 replacements" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Preview replacement" }).click();
  const apply = page.getByRole("button", { name: "Apply 1 replacements" });
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 3 rows",
  );
  await expect(
    page.getByRole("heading", { name: "4. Repair mapped values" }),
  ).toBeFocused();
  await expect(
    page.getByText("1 repair steps applied.", { exact: false }),
  ).toBeVisible();
  const original = page.locator('[aria-label="Scrollable source table"]');
  await expect(
    original.getByRole("cell", { name: "Replacement stool", exact: true }),
  ).toHaveCount(0);
  await expect(
    original.getByRole("cell", { name: "000123", exact: true }),
  ).toHaveCount(2);
  await expect(
    original.getByRole("cell", { name: "01/02/2026", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Preview replacement" }).click();
  await expect(page.getByRole("status")).toContainText("0 cells will change");
  await expect(
    page.getByRole("button", { name: "Apply 0 replacements" }),
  ).toBeDisabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: "test-results/repair-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.screenshot({
    path: "test-results/repair-mobile.png",
    fullPage: true,
  });
  expect(errors).toEqual([]);
});

test("explicit date format changes invalidate previews and preserve source values offline", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
  await page.context().setOffline(true);
  await page
    .getByRole("combobox", { name: "Repair operation" })
    .selectOption("date");
  const format = page.getByRole("combobox", { name: "Source date format" });
  await format.selectOption("MM/DD/YYYY");
  await page.getByRole("button", { name: "Preview date conversion" }).click();
  const preview = page.locator('[aria-label="Repair preview examples"]');
  await expect(
    preview.getByRole("cell", { name: "2026-01-02", exact: true }),
  ).toBeVisible();
  await format.selectOption("DD/MM/YYYY");
  await expect(
    page.getByRole("button", { name: "Apply 1 replacements" }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "Preview date conversion" }).focus();
  await page.keyboard.press("Enter");
  await expect(
    preview.getByRole("cell", { name: "2026-02-01", exact: true }),
  ).toBeVisible();
  await expect(
    preview.getByRole("cell", { name: "01/02/2026", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/date-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/date-mobile.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Apply 1 replacements" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 3 rows",
  );
  await expect(
    page.getByRole("heading", { name: "4. Repair mapped values" }),
  ).toBeFocused();
  await expect(
    page
      .locator('[aria-label="Scrollable source table"]')
      .getByRole("cell", { name: "01/02/2026", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Preview date conversion" }).click();
  await expect(page.getByRole("status")).toContainText("0 cells will change");
  await expect(
    page.getByRole("button", { name: "Apply 0 replacements" }),
  ).toBeDisabled();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(errors).toEqual([]);
});
