import { expect, test, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";

async function sample(page: Page) {
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await page.locator("#repair-value").fill("Saved label");
  await page
    .getByRole("button", { name: "Preview replacement", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Apply 1 replacements", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Repair applied");
}

async function recipe(page: Page) {
  await page
    .getByRole("button", { name: "Prepare recipe download", exact: true })
    .click();
  const event = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download recipe JSON", exact: true })
    .click();
  return readFile((await (await event).path())!, "utf8");
}

test("replacement consent follows the selected file, settings and exact open revision", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await sample(page);
  await page
    .getByRole("button", { name: "Undo last step", exact: true })
    .click();
  const originalRecipe = await recipe(page);
  const settings = page.locator('[aria-labelledby="import-heading"]');
  const replace = settings.getByRole("checkbox", {
    name: "I understand importing replaces",
  });
  const confirm = settings.getByRole("checkbox", {
    name: "I confirm the delimiter",
  });
  const button = settings.getByRole("button", {
    name: "Import source preview",
  });
  await expect(replace).toBeVisible();
  await expect(replace).not.toBeChecked();
  await confirm.check();
  await expect(button).toBeDisabled();
  await replace.check();
  await expect(button).toBeEnabled();
  await page
    .getByRole("combobox", { name: "Delimiter", exact: true })
    .selectOption(";");
  await expect(confirm).not.toBeChecked();
  await expect(replace).not.toBeChecked();
  await confirm.check();
  await replace.check();
  await page
    .getByRole("combobox", { name: "Delimiter", exact: true })
    .selectOption(",");
  await confirm.check();
  await replace.check();
  await page
    .getByRole("button", { name: "Redo next step", exact: true })
    .click();
  await expect(replace).not.toBeChecked();
  await expect(button).toBeDisabled();
  await page
    .getByRole("button", { name: "Undo last step", exact: true })
    .click();
  await confirm.check();
  await replace.check();
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await expect(confirm).not.toBeChecked();
  await expect(replace).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Redo next step", exact: true }),
  ).toBeEnabled();
  expect(await recipe(page)).toBe(originalRecipe);
  await settings.screenshot({
    path: `/tmp/importdesk-replacement-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await settings.screenshot({
    path: `/tmp/importdesk-replacement-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await confirm.check();
  await replace.focus();
  await page.keyboard.press("Space");
  await page.keyboard.press(
    browserName === "webkit" && process.platform === "darwin"
      ? "Alt+Tab"
      : "Tab",
  );
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#source-heading")).toBeFocused();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await expect(page.locator("#history-heading")).toHaveCount(0);
  await expect(replace).not.toBeChecked();
  await expect(button).toBeDisabled();
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
});

test("failed and cancelled replacements preserve repairs, redo and the explicitly saved original", async ({
  page,
}) => {
  const errors: string[] = [];
  const payloads: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.postData() || !["GET", "HEAD"].includes(request.method()))
      payloads.push(request.url());
  });
  await page.goto("/");
  await sample(page);
  await page
    .getByRole("button", { name: "Undo last step", exact: true })
    .click();
  const saved = page.locator('[aria-labelledby="saved-session-heading"]');
  await saved.getByRole("checkbox", { name: "I allow saving" }).check();
  await saved
    .getByRole("button", { name: "Prepare session save", exact: true })
    .click();
  const originalEvent = page.waitForEvent("download");
  await saved.getByRole("link", { name: "Download original backup" }).click();
  const original = await readFile((await (await originalEvent).path())!);
  await saved
    .getByRole("button", { name: "Save prepared session", exact: true })
    .click();
  await expect(saved).toContainText("Save completed");
  const prior = await recipe(page);
  const choose = page.getByLabel("Choose CSV", { exact: true });
  const replace = page.getByRole("checkbox", {
    name: "I understand importing replaces",
  });
  const confirm = page.getByRole("checkbox", {
    name: "I confirm the delimiter",
  });
  const button = page.getByRole("button", { name: "Import source preview" });
  await choose.setInputFiles({
    name: "bad.csv",
    mimeType: "text/csv",
    buffer: Buffer.from([255]),
  });
  await confirm.check();
  await replace.check();
  await button.click();
  await expect(page.getByRole("alert")).toContainText("UTF-8");
  await expect(page.getByRole("alert")).toBeFocused();
  expect(await recipe(page)).toBe(prior);
  await choose.setInputFiles({
    name: "long.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id\n" + "0009\n".repeat(100000)),
  });
  await confirm.check();
  await replace.check();
  await button.click();
  await page
    .getByRole("button", { name: "Cancel processing", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Processing cancelled");
  expect(await recipe(page)).toBe(prior);
  await expect(
    page.getByRole("button", { name: "Redo next step", exact: true }),
  ).toBeEnabled();
  await choose.setInputFiles({
    name: "new.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id\n000555"),
  });
  await confirm.check();
  await replace.check();
  await button.click();
  await expect(page.getByRole("status")).toContainText("1 source rows ready");
  await expect(page.locator("#history-heading")).toHaveCount(0);
  await saved
    .getByRole("button", { name: "Inspect saved session", exact: true })
    .click();
  await expect(saved).toContainText("0 active steps · 1 redo steps");
  await saved.getByRole("checkbox", { name: "I confirm replacing" }).check();
  await saved
    .getByRole("button", { name: "Reopen saved session", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "0 active steps; 1 redo steps",
  );
  await saved
    .getByRole("button", { name: "Prepare session save", exact: true })
    .click();
  const repeatedEvent = page.waitForEvent("download");
  await saved.getByRole("link", { name: "Download original backup" }).click();
  expect(await readFile((await (await repeatedEvent).path())!)).toEqual(
    original,
  );
  expect(errors).toEqual([]);
  expect(payloads).toEqual([]);
});
