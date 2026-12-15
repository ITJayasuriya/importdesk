import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("operator previews custom rules, replaces, undoes and exports replayable safe snapshots offline", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.postData()) payloads.push(request.url());
  });
  await page.goto("/");
  await page.getByLabel("Choose CSV", { exact: true }).setInputFiles({
    name: "parts.csv",
    mimeType: "text/csv",
    buffer: await readFile(new URL("../fixtures/parts.csv", import.meta.url)),
  });
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
    .check();
  await page
    .getByRole("button", { name: "Import source preview", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("3 source rows ready");
  const recipe = JSON.parse(
    await readFile(
      new URL("../fixtures/parts-recipe.json", import.meta.url),
      "utf8",
    ),
  );
  const file = page.getByLabel("Choose custom destination recipe JSON", {
    exact: true,
  });
  await file.setInputFiles({
    name: "parts-recipe.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(recipe)),
  });
  const panel = page.locator('[aria-labelledby="custom-recipe-heading"]');
  const preview = panel.getByRole("button", {
    name: "Preview custom recipe replacement",
    exact: true,
  });
  await expect(preview).toBeDisabled();
  await panel
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await page.context().setOffline(true);
  await preview.click();
  await expect(page.locator("#custom-recipe-preview-heading")).toBeFocused();
  await expect(panel).toContainText("2 accepted + 1 rejected");
  await expect(panel).toContainText("Unmapped optional field");
  await expect(
    page.getByRole("region", { name: "Custom recipe destination rules" }),
  ).toContainText('allowed: "Ready"');
  await expect(
    page.getByRole("button", {
      name: "Prepare export for review",
      exact: true,
    }),
  ).toHaveCount(0);
  const apply = panel.getByRole("button", {
    name: "Replace with 1 recipe steps",
    exact: true,
  });
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#custom-recipe-heading")).toBeFocused();
  await page
    .getByRole("button", { name: "Undo last step", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "0 active steps; 2 rejected rows",
  );
  await expect(page.locator("#history-heading")).toBeFocused();
  await page
    .getByRole("button", { name: "Redo next step", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "1 active steps; 1 rejected rows",
  );
  await page
    .getByRole("button", { name: "Browse matching issues", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("1 matching issues");
  await expect(page.locator('[aria-label="All Parts issues"]')).toContainText(
    "bad",
  );
  await page
    .locator("label")
    .filter({ hasText: "Export accepted rows plus" })
    .locator("input")
    .check();
  await page
    .getByRole("button", { name: "Prepare export for review", exact: true })
    .click();
  await expect(page.locator("#receipt-heading")).toBeFocused();
  const event = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download accepted CSV (2 rows)", exact: true })
    .click();
  expect(await readFile((await (await event).path())!, "utf8")).toContain(
    '"000001","1.234567890123456789","Ready",""',
  );
  const receiptEvent = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download receipt JSON", exact: true })
    .click();
  const receipt = JSON.parse(
    await readFile((await (await receiptEvent).path())!, "utf8"),
  );
  expect(receipt.snapshot.recipe).toMatchObject({
    ...recipe,
    source: {
      headers: recipe.source.headers,
      digest: expect.stringMatching(/^[a-f0-9]{64}$/),
    },
  });
  expect(receipt.snapshot.recipe.source.digest).not.toBe(recipe.source.digest);
  expect(receipt.accepted + receipt.rejected).toBe(3);
  await page.screenshot({
    path: `test-results/custom-replay-${browserName}-desktop.png`,
    fullPage: true,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({
    path: `test-results/custom-replay-${browserName}-mobile.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.context().setOffline(false);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(
    await page.evaluate(async () => ({
      local: localStorage.length,
      databases: (await indexedDB.databases()).length,
    })),
  ).toEqual({ local: 0, databases: 0 });
  await panel
    .getByRole("button", {
      name: "Prepare custom recipe download",
      exact: true,
    })
    .click();
  const recipeEvent = page.waitForEvent("download");
  await panel
    .getByRole("link", { name: "Download custom recipe JSON", exact: true })
    .click();
  const saved = JSON.parse(
    await readFile((await (await recipeEvent).path())!, "utf8"),
  );
  expect(saved).toEqual(receipt.snapshot.recipe);
  await file.setInputFiles({
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"version":99}'),
  });
  await panel
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await preview.click();
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(
    page.locator('[aria-label="Scrollable source table"]'),
  ).toContainText("000001");
  await file.setInputFiles({
    name: "saved.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(saved)),
  });
  await panel
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await preview.click();
  await expect(panel).toContainText("2 accepted + 1 rejected");
  await panel
    .getByRole("button", { name: "Replace with 1 recipe steps", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "1 active steps; 1 rejected rows",
  );
  expect(errors).toEqual([]);
  expect(payloads).toEqual([]);
});
