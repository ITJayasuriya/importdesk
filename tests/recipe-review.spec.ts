import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

async function openSample(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
}

test("operator downloads, reopens and explicitly replaces recipe offline without altering originals", async ({
  page,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData()) payloads.push(r.url());
  });
  await page.goto("/");
  await openSample(page);
  await page.context().setOffline(true);
  await page
    .getByRole("textbox", { name: "Replacement value", exact: true })
    .fill("Spare stool");
  await page.getByRole("button", { name: "Preview replacement" }).click();
  await page.getByRole("button", { name: "Apply 1 replacements" }).click();
  await page.getByRole("button", { name: "Prepare recipe download" }).click();
  const link = page.getByRole("link", {
    name: "Download recipe JSON",
    exact: true,
  });
  const oldUrl = (await link.getAttribute("href"))!;
  const event = page.waitForEvent("download");
  await link.click();
  const download = await event;
  const text = await readFile((await download.path())!, "utf8");
  const recipe = JSON.parse(text);
  expect(recipe.steps).toEqual([{ column: 1, value: "Spare stool" }]);
  await openSample(page);
  expect(
    await page.evaluate(async (url) => {
      try {
        await fetch(url);
        return false;
      } catch {
        return true;
      }
    }, oldUrl),
  ).toBe(true);
  const file = page.locator(
    'input[type="file"][accept=".json,application/json"]',
  );
  await file.setInputFiles({
    name: "recipe.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  const preview = page.getByRole("button", {
    name: "Preview recipe replacement",
  });
  await expect(preview).toBeDisabled();
  await page
    .getByRole("checkbox", { name: "I understand this replaces" })
    .check();
  await preview.click();
  const heading = page.getByRole("heading", {
    name: "Inspect recipe replacement",
  });
  await expect(heading).toBeFocused();
  await expect(
    page.getByText("0 current steps → 1 proposed steps.", { exact: false }),
  ).toBeVisible();
  const apply = page.getByRole("button", {
    name: "Replace with 1 recipe steps",
  });
  await heading.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/recipe-desktop.png" });
  await page.setViewportSize({ width: 360, height: 800 });
  await heading.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/recipe-mobile.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  // An unrelated worker command invalidates the preview and its apply button.
  await page.getByRole("button", { name: "Review duplicate rows" }).click();
  await expect(apply).toHaveCount(0);
  await preview.click();
  await apply.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/recipe-mobile-apply.png" });
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 3 rows",
  );
  await expect(
    page.locator('[aria-label="Scrollable source table"]'),
  ).not.toContainText("Spare stool");
  // Empty recipes deliberately reset, rather than append or silently keep repairs.
  await file.setInputFiles({
    name: "reset.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify({ ...recipe, steps: [] })),
  });
  await page
    .getByRole("checkbox", { name: "I understand this replaces" })
    .check();
  await preview.click();
  await page
    .getByRole("button", { name: "Replace with 0 recipe steps" })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 4 rows",
  );
  await expect(
    page.getByRole("heading", { name: "7. Save or replay a recipe" }),
  ).toBeFocused();
  expect(payloads).toEqual([]);
});

test("recipe input rejects oversized and malformed files and blocks mapping mismatch", async ({
  page,
}) => {
  await page.goto("/");
  await openSample(page);
  const file = page.locator(
    'input[type="file"][accept=".json,application/json"]',
  );
  const preview = page.getByRole("button", {
    name: "Preview recipe replacement",
  });
  const consent = page.getByRole("checkbox", {
    name: "I understand this replaces",
  });
  await file.setInputFiles({
    name: "large.json",
    mimeType: "application/json",
    buffer: Buffer.alloc(4 * 1024 * 1024 + 1, 32),
  });
  await consent.check();
  await preview.click();
  await expect(page.getByRole("alert")).toContainText("exceeds 4 MiB");
  await expect(page.getByRole("alert")).toBeFocused();
  await file.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":99}'),
  });
  await expect(consent).not.toBeChecked();
  await consent.check();
  await preview.click();
  await expect(page.getByRole("alert")).toContainText("Recipe version");
  await page.getByRole("button", { name: "Prepare recipe download" }).click();
  const event = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download recipe JSON" }).click();
  const recipe = JSON.parse(
    await readFile((await (await event).path())!, "utf8"),
  );
  recipe.mapping.label = 2;
  recipe.mapping.category = 1;
  recipe.steps = [{ column: 2, value: "x" }];
  await file.setInputFiles({
    name: "mapping.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(recipe)),
  });
  await consent.check();
  await preview.click();
  await expect(
    page.getByText("Recipe mapping differs.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Replace with 1 recipe steps" }),
  ).toBeDisabled();
});
