import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";

test("schema files reject damaged UTF-8 without inventing replacement characters", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  const schema = {
    version: 1,
    id: "labels",
    label: "Exact labels",
    fields: [
      {
        id: "label",
        label: "Damaged",
        type: "string",
        required: true,
        unique: false,
      },
    ],
  };
  const panel = page.locator('[aria-labelledby="destination-heading"]');
  const file = page.getByLabel("Choose destination schema JSON");
  await file.setInputFiles({
    name: "damaged.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify(schema).replace("Damaged", "\xff"),
      "latin1",
    ),
  });
  await expect(panel.getByRole("alert")).toContainText("UTF-8");
  await expect(panel.getByRole("alert")).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await panel.screenshot({
    path: `test-results/schema-utf8-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await panel.screenshot({
    path: `test-results/schema-utf8-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    panel.getByRole("button", { name: "Inspect destination values" }),
  ).toHaveCount(0);
  await expect(
    panel.getByRole("link", { name: "Download destination schema JSON" }),
  ).toHaveCount(0);
  const exact = {
    ...schema,
    fields: [{ ...schema.fields[0], label: "Chaise é · 椅子 · �" }],
  };
  await file.setInputFiles({
    name: "unicode.json",
    mimeType: "application/json",
    buffer: Buffer.from("\ufeff" + JSON.stringify(exact)),
  });
  await expect(panel.getByRole("alert")).toHaveCount(0);
  await expect(
    panel.getByRole("combobox", { name: exact.fields[0]!.label }),
  ).toBeVisible();
  const pending = page.waitForEvent("download");
  await panel
    .getByRole("link", { name: "Download destination schema JSON" })
    .click();
  expect(
    JSON.parse(await readFile((await (await pending).path())!, "utf8")),
  ).toEqual(exact);
  await expect(
    page
      .getByRole("region", { name: "Scrollable source table" })
      .getByRole("cell", { name: "000123", exact: true }),
  ).toHaveCount(2);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});

test("recipe files reject damaged UTF-8 and recover with exact Unicode repair values", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
  await page.locator("#repair-value").fill("Original repair");
  await page
    .getByRole("button", { name: "Preview replacement", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Apply 1 replacements", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 3 rows",
  );
  await page
    .getByRole("button", { name: "Prepare recipe download", exact: true })
    .click();
  const pending = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download recipe JSON", exact: true })
    .click();
  const recipe = JSON.parse(
    await readFile((await (await pending).path())!, "utf8"),
  );
  recipe.steps = [{ column: 1, value: "Damaged" }];
  const panel = page.locator('[aria-labelledby="recipe-heading"]');
  const file = page.getByLabel("Choose recipe JSON", { exact: true });
  const preview = panel.getByRole("button", {
    name: "Preview recipe replacement",
    exact: true,
  });
  const consent = panel.getByRole("checkbox", {
    name: "I understand this replaces",
  });
  await file.setInputFiles({
    name: "damaged.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify(recipe).replace("Damaged", "\xff"),
      "latin1",
    ),
  });
  await consent.check();
  await preview.click();
  await expect(panel.getByRole("alert")).toContainText("UTF-8");
  await expect(panel.getByRole("alert")).toBeFocused();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await panel.screenshot({
    path: `test-results/recipe-utf8-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await panel.screenshot({
    path: `test-results/recipe-utf8-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(
    panel.getByRole("button", {
      name: "Replace with 1 recipe steps",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(
    page.locator('[aria-labelledby="history-heading"]'),
  ).toContainText("1 active step");
  const value = "Chaise é · 椅子 · �";
  recipe.steps = [{ column: 1, value }];
  await file.setInputFiles({
    name: "unicode.json",
    mimeType: "application/json",
    buffer: Buffer.from("\ufeff" + JSON.stringify(recipe)),
  });
  await consent.check();
  await preview.click();
  await expect(panel.locator("#recipe-preview-heading")).toBeFocused();
  await expect(
    panel.getByRole("cell").filter({ hasText: value }),
  ).toBeVisible();
  await panel
    .getByRole("button", { name: "Replace with 1 recipe steps", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 3 rows",
  );
  await page
    .getByRole("button", { name: "Prepare recipe download", exact: true })
    .click();
  const again = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download recipe JSON", exact: true })
    .click();
  expect(
    JSON.parse(await readFile((await (await again).path())!, "utf8")).steps,
  ).toEqual([{ column: 1, value }]);
  await expect(
    page
      .getByRole("region", { name: "Scrollable source table" })
      .getByRole("cell", { name: "000123", exact: true }),
  ).toHaveCount(2);
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});
