import { test, expect, type Page, type Locator } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

async function importRows(page: Page, name: string, count = 51) {
  await page.goto("/");
  await page.getByLabel("Choose CSV", { exact: true }).setInputFiles({
    name,
    mimeType: "text/csv",
    buffer: Buffer.from(
      "asset_id,label,category,location,inspection_date,quantity\n" +
        Array.from(
          { length: count },
          () => "000123,,gear,Hall,01/02/2026,1",
        ).join("\n"),
    ),
  });
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.locator("#source-heading")).toBeFocused();
}

test("mobile source and duplicate table headings wrap at words within a scrollable region", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await importRows(page, "inventory.csv", 2);
  const source = page.locator('[aria-label="Scrollable source table"]');
  const lineCount = (header: Locator) =>
    header.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return [
        ...new Set(
          [...range.getClientRects()]
            .filter((rect) => rect.width > 1)
            .map((rect) => rect.top),
        ),
      ].length;
    });
  expect(
    await lineCount(
      source.getByRole("columnheader", { name: "Source line", exact: true }),
    ),
  ).toBeLessThanOrEqual(2);
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await page.getByRole("button", { name: "Review duplicate rows" }).click();
  const duplicates = page.locator(
    '[aria-label="Unresolved duplicate members"]',
  );
  expect(
    await lineCount(
      duplicates.getByRole("columnheader", {
        name: "Source line",
        exact: true,
      }),
    ),
  ).toBeLessThanOrEqual(2);
  for (const region of [source, duplicates]) {
    expect(
      await region.evaluate(
        (element) => element.scrollWidth > element.clientWidth,
      ),
    ).toBe(true);
    await expect(
      region.getByRole("cell", { name: "000123", exact: true }),
    ).toHaveCount(2);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await duplicates.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/table-headings-mobile.png" });
});

test("source and duplicate pagination move focus to the updated results, including the final page", async ({
  page,
  browserName,
}) => {
  await importRows(page, "inventory.csv");
  await page.getByRole("button", { name: "Next page", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#source-heading")).toBeFocused();
  const source = page.locator('[aria-label="Scrollable source table"]');
  await expect(source.locator("tbody tr")).toHaveCount(1);
  await expect(source.locator("tbody th")).toHaveText("51");
  await page
    .getByRole("button", { name: "Previous page", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#source-heading")).toBeFocused();
  await expect(source.locator("tbody tr")).toHaveCount(50);
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText(
    "51 rows need attention",
  );
  await expect(page.locator("#required-heading")).toBeFocused();
  await page.getByRole("button", { name: "Review duplicate rows" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#duplicates-heading")).toBeFocused();
  await page.getByRole("button", { name: "Next duplicate page" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#duplicates-heading")).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Next duplicate page" }),
  ).toBeDisabled();
  await expect(
    page.locator('[aria-label="Unresolved duplicate members"] tbody tr'),
  ).toHaveCount(1);
  // macOS WebKit uses Option+Tab to include every control and link.
  // The updated heading precedes the table in sequential keyboard order.
  await page.keyboard.press(
    browserName === "webkit" && process.platform === "darwin"
      ? "Alt+Tab"
      : "Tab",
  );
  await expect(
    page.getByRole("button", { name: "Review duplicate rows" }),
  ).toBeFocused();
});

test("long filenames and schema labels reflow at 320px and with 200 percent text and spacing", async ({
  page,
  browserName,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await importRows(page, `inventory-${"long".repeat(35)}.csv`, 1);
  const schema = JSON.parse(
    await readFile(
      new URL("../fixtures/parts-schema.json", import.meta.url),
      "utf8",
    ),
  );
  schema.label = "Destination".repeat(9);
  schema.fields[0].label = "Identifier".repeat(10);
  await page.getByLabel("Choose destination schema JSON").setInputFiles({
    name: "schema.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(schema)),
  });
  await expect(
    page.locator("#destination-heading").locator(".."),
  ).toContainText(schema.label);
  const noOverflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  expect(await noOverflow()).toBe(true);
  const region = page.locator('[aria-label="Scrollable source table"]');
  expect(await region.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(
    true,
  );
  await region.focus();
  await expect(region).toBeFocused();
  await page.keyboard.press("ArrowRight", { delay: 100 });
  await expect
    .poll(() => region.evaluate((el) => el.scrollLeft))
    .toBeGreaterThan(0);
  await page.locator("#source-heading").scrollIntoViewIfNeeded();
  await page.screenshot({ path: `test-results/reflow-${browserName}-320.png` });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addStyleTag({
    content:
      ":root { font-size: 200%; } * { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }",
  });
  expect(await noOverflow()).toBe(true);
  const confirm = page.getByRole("checkbox", {
    name: "I confirm the delimiter",
  });
  await confirm.focus();
  await expect(confirm).toBeInViewport();
  await page.screenshot({
    path: `test-results/reflow-${browserName}-text-200.png`,
  });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
});

test("forced colors keep disabled controls distinct and keyboard focus visible", async ({
  page,
  browserName,
}) => {
  await page.emulateMedia({ forcedColors: "active", reducedMotion: "reduce" });
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  const submit = page.getByRole("button", { name: "Import source preview" });
  await expect(submit).toBeDisabled();
  await expect(submit).toHaveCSS("opacity", "1");
  const confirm = page.getByRole("checkbox", {
    name: "I confirm the delimiter",
  });
  await confirm.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press(
    browserName === "webkit" && process.platform === "darwin"
      ? "Alt+Tab"
      : "Tab",
  );
  await expect(submit).toBeFocused();
  await expect(submit).toHaveCSS("outline-style", "solid");
  await expect(submit).toHaveCSS("outline-width", "3px");
  await page.screenshot({
    path: `test-results/contrast-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await submit.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/contrast-${browserName}-mobile.png`,
  });
  await page.keyboard.press("Enter");
  await expect(page.locator("#source-heading")).toBeFocused();
});

test("focused repair inputs leave their labels clear at enlarged text sizes", async ({
  page,
  browserName,
}) => {
  async function clearLabel(input: Locator) {
    await input.focus();
    await expect(input).toBeInViewport();
    const gap = await input.evaluate((element: HTMLInputElement) => {
      const range = document.createRange();
      range.selectNodeContents(element.labels![0]!.firstChild!);
      const style = getComputedStyle(element);
      return (
        element.getBoundingClientRect().top -
        parseFloat(style.outlineWidth) -
        parseFloat(style.outlineOffset) -
        range.getBoundingClientRect().bottom
      );
    });
    expect(
      gap,
      "Focus outline must clear the visible input label",
    ).toBeGreaterThanOrEqual(0);
  }
  await importRows(page, "label-spacing.csv", 1);
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await page.addStyleTag({ content: ":root { font-size: 200%; }" });
  const operation = page.getByRole("combobox", {
    name: "Repair operation",
    exact: true,
  });
  for (const [value, inputIds] of [
    ["fill", ["repair-value"]],
    ["map-value", ["repair-from", "repair-value"]],
    ["set-cell", ["repair-record", "repair-value"]],
  ] as const) {
    await operation.selectOption(value);
    for (const id of inputIds) await clearLabel(page.locator(`#${id}`));
  }
  await page
    .locator("#repair-heading")
    .locator("..")
    .screenshot({ path: `/tmp/importdesk-label-spacing-${browserName}.png` });
  await page.goto("/");
  await page
    .getByLabel("Choose CSV", { exact: true })
    .setInputFiles("fixtures/parts.csv");
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await page
    .getByLabel("Choose custom destination recipe JSON")
    .setInputFiles("fixtures/parts-recipe.json");
  await page
    .getByRole("checkbox", {
      name: "I confirm replacing the active destination",
    })
    .check();
  await page
    .getByRole("button", { name: "Preview custom recipe replacement" })
    .click();
  await page
    .getByRole("button", { name: "Replace with 1 recipe steps" })
    .click();
  await page.addStyleTag({ content: ":root { font-size: 200%; }" });
  const customOperation = page.getByRole("combobox", {
    name: "Custom repair operation",
  });
  await customOperation.selectOption("map-value");
  await clearLabel(
    page.getByRole("textbox", { name: "Exact current value", exact: true }),
  );
  await clearLabel(
    page.getByRole("textbox", { name: "Custom replacement value" }),
  );
  await customOperation.selectOption("set-cell");
  await clearLabel(
    page.getByRole("spinbutton", { name: "Stable source record number" }),
  );
  await clearLabel(
    page.getByRole("textbox", { name: "Custom replacement value" }),
  );
  await page
    .locator("#custom-step-heading")
    .locator("..")
    .screenshot({
      path: `/tmp/importdesk-custom-label-spacing-${browserName}.png`,
    });
});
