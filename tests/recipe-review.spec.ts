import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

async function openSample(
  page: import("@playwright/test").Page,
  replacing = false,
) {
  await page.getByText("Try inventory sample", { exact: true }).click();
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
    .check();
  if (replacing)
    await page
      .getByRole("checkbox", { name: "I understand importing replaces" })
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
  await page.locator("#repair-value").fill("Spare stool");
  await page.getByText("Preview replacement", { exact: true }).click();
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await page.getByText("Prepare recipe download", { exact: true }).click();
  const link = page.getByText("Download recipe JSON", { exact: true });
  const oldUrl = (await link.getAttribute("href"))!;
  const event = page.waitForEvent("download");
  await link.click();
  const download = await event;
  const text = await readFile((await download.path())!, "utf8");
  const recipe = JSON.parse(text);
  expect(recipe.steps).toEqual([{ column: 1, value: "Spare stool" }]);
  await openSample(page, true);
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
  const file = page.getByLabel("Choose recipe JSON", { exact: true });
  await file.setInputFiles({
    name: "recipe.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  const preview = page.getByText("Preview recipe replacement", { exact: true });
  await expect(preview).toBeDisabled();
  await page
    .locator("label")
    .filter({ hasText: "I understand this replaces" })
    .locator("input")
    .check();
  await preview.click();
  const heading = page.locator("#recipe-preview-heading");
  await expect(heading).toBeFocused();
  await expect(
    page.getByText("0 current steps → 1 proposed steps.", { exact: false }),
  ).toBeVisible();
  const apply = page.getByText("Replace with 1 recipe steps", { exact: true });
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
  await page.getByText("Review duplicate rows", { exact: true }).click();
  await expect(apply).toHaveCount(0);
  await preview.click();
  await apply.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/recipe-mobile-apply.png" });
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[role="status"]')).toContainText(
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
    .locator("label")
    .filter({ hasText: "I understand this replaces" })
    .locator("input")
    .check();
  await preview.click();
  await page.getByText("Replace with 0 recipe steps", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "Repair applied. 4 rows",
  );
  await expect(page.locator("#recipe-heading")).toBeFocused();
  expect(payloads).toEqual([]);
});

test("recipe input rejects oversized and malformed files and blocks mapping mismatch", async ({
  page,
}) => {
  await page.goto("/");
  await openSample(page);
  const file = page.getByLabel("Choose recipe JSON", { exact: true });
  const preview = page.getByText("Preview recipe replacement", { exact: true });
  const consent = page
    .locator("label")
    .filter({ hasText: "I understand this replaces" })
    .locator("input");
  await file.setInputFiles({
    name: "large.json",
    mimeType: "application/json",
    buffer: Buffer.alloc(4 * 1024 * 1024 + 1, 32),
  });
  await consent.check();
  await preview.click();
  await expect(page.locator('[role="alert"]')).toContainText("exceeds 4 MiB");
  await expect(page.locator('[role="alert"]')).toBeFocused();
  await file.setInputFiles({
    name: "broken.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":99}'),
  });
  await expect(consent).not.toBeChecked();
  await consent.check();
  await preview.click();
  await expect(page.locator('[role="alert"]')).toContainText("Recipe version");
  await page.getByText("Prepare recipe download", { exact: true }).click();
  const event = page.waitForEvent("download");
  await page.getByText("Download recipe JSON", { exact: true }).click();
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
    page.getByText("Replace with 1 recipe steps", { exact: true }),
  ).toBeDisabled();
});

test("replacing the active recipe can discard redo even when no active values change", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await openSample(page);
  await page.context().setOffline(true);
  await page.locator("#repair-value").fill("Spare stool");
  await page.getByText("Preview replacement", { exact: true }).click();
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await page.getByText("Undo last step", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "0 active steps; 1 redo steps",
  );
  await page.getByText("Prepare recipe download", { exact: true }).click();
  const event = page.waitForEvent("download");
  await page.getByText("Download recipe JSON", { exact: true }).click();
  const text = await readFile((await (await event).path())!, "utf8");
  expect(JSON.parse(text).steps).toEqual([]);
  await page.getByLabel("Choose recipe JSON", { exact: true }).setInputFiles({
    name: "active.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await page
    .locator("label")
    .filter({ hasText: "I understand this replaces" })
    .locator("input")
    .check();
  await page.getByText("Preview recipe replacement", { exact: true }).click();
  const apply = page.getByText("Replace with 0 recipe steps", { exact: true });
  await expect(apply).toBeDisabled();
  await page
    .locator("label")
    .filter({ hasText: "I confirm the next applied repair discards" })
    .locator("input")
    .check();
  await expect(apply).toBeEnabled();
  await page.locator("#recipe-preview-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/recipe-redo-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#recipe-preview-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/recipe-redo-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#recipe-heading")).toBeFocused();
  await expect(
    page.getByText("Redo next step", { exact: true }),
  ).toBeDisabled();
  await expect(
    page.locator('[aria-label="Scrollable source table"]'),
  ).not.toContainText("Spare stool");
  await page.getByLabel("Choose recipe JSON", { exact: true }).setInputFiles({
    name: "same.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await page
    .locator("label")
    .filter({ hasText: "I understand this replaces" })
    .locator("input")
    .check();
  await page.getByText("Preview recipe replacement", { exact: true }).click();
  await expect(apply).toBeDisabled();
});
