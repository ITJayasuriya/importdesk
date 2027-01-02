import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("custom scalar authoring previews exact values, branches with consent and survives saved-session reload offline", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  await page.goto("/");
  await page.getByLabel("Choose CSV", { exact: true }).setInputFiles({
    name: "parts.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "serial,cost,status,date\n000001,1.234567890123456789, Ready ,01/02/2026\n000002,bad,Ready,02/03/2026\n000003,2.50,ready,\n",
    ),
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
    await readFile("fixtures/parts-recipe.json", "utf8"),
  );
  recipe.source.headers.push("date");
  recipe.destination.fields.push({
    id: "date",
    label: "Inspection date",
    type: "date",
    required: true,
    unique: false,
  });
  await page
    .getByLabel("Choose destination schema JSON", { exact: true })
    .setInputFiles({
      name: "parts.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(recipe.destination)),
    });
  const imported = page.locator('[aria-labelledby="custom-recipe-heading"]');
  const destination = page.locator('[aria-labelledby="destination-heading"]');
  await destination
    .locator("label")
    .filter({ hasText: "I confirm the custom destination" })
    .locator("input")
    .check();
  const previewDestination = destination.getByRole("button", {
    name: "Preview mapped destination",
    exact: true,
  });
  await expect(previewDestination).toBeDisabled();
  const replacementConsent = destination
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input");
  await replacementConsent.check();
  await page.context().setOffline(true);
  await previewDestination.click();
  await expect(
    destination.locator("#destination-preview-heading"),
  ).toBeFocused();
  const activate = destination.getByRole("button", {
    name: "Replace with 0 recipe steps",
    exact: true,
  });
  await expect(
    imported.getByRole("button", {
      name: "Replace with 0 recipe steps",
      exact: true,
    }),
  ).toHaveCount(0);
  await replacementConsent.uncheck();
  await expect(activate).toHaveCount(0);
  await replacementConsent.check();
  await previewDestination.click();
  await destination.screenshot({
    path: `/tmp/importdesk-activation-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  for (const select of await destination.locator("select").all()) {
    expect(
      await select.evaluate((node) => node.getBoundingClientRect().height),
    ).toBeGreaterThanOrEqual(44);
    expect(
      await select.evaluate((node) =>
        parseFloat(getComputedStyle(node).fontSize),
      ),
    ).toBeGreaterThanOrEqual(16);
  }
  await destination.screenshot({
    path: `/tmp/importdesk-activation-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await activate.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#custom-step-heading")).toBeFocused();
  const panel = page.locator('[aria-labelledby="custom-step-heading"]');
  const operation = panel.getByRole("combobox", {
    name: "Custom repair operation",
    exact: true,
  });
  const field = panel.getByRole("combobox", {
    name: "Custom destination field",
    exact: true,
  });
  const preview = panel.getByRole("button", {
    name: "Preview custom repair",
    exact: true,
  });
  const apply = panel.getByRole("button", {
    name: "Apply proposed repair",
    exact: true,
  });
  const value = panel.getByRole("textbox", {
    name: "Custom replacement value",
    exact: true,
  });
  const inspectApply = async () => {
    await preview.click();
    await expect(page.locator("#custom-step-preview-heading")).toBeFocused();
    await expect(
      imported.getByRole("button", { name: /Replace with .* recipe steps/ }),
    ).toHaveCount(0);
    await apply.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#custom-step-heading")).toBeFocused();
  };
  await expect(field.locator("option")).not.toContainText(["Notes"]);
  await field.selectOption("status");
  await inspectApply();
  await operation.selectOption("map-value");
  await field.selectOption("status");
  await panel
    .getByRole("textbox", { name: "Exact current value", exact: true })
    .fill("ready");
  await value.fill("Ready");
  await preview.click();
  await expect(page.locator("#custom-step-preview-heading")).toBeFocused();
  await expect(apply).toBeVisible();
  await value.fill("Other");
  await expect(value).toHaveValue("Other");
  await expect(apply).toHaveCount(0);
  await value.fill("Ready");
  await inspectApply();
  await operation.selectOption("set-cell");
  await field.selectOption("cost");
  await panel
    .getByRole("spinbutton", {
      name: "Stable source record number",
      exact: true,
    })
    .fill("4");
  await value.fill("2.75");
  await preview.click();
  await expect(apply).toHaveCount(0);
  await panel
    .getByRole("spinbutton", {
      name: "Stable source record number",
      exact: true,
    })
    .fill("2");
  await inspectApply();
  await operation.selectOption("fill");
  await field.selectOption("date");
  await value.fill("2026-04-05");
  await inspectApply();
  await operation.selectOption("date");
  await field.selectOption("date");
  await inspectApply();
  await expect(page.getByRole("status")).toContainText(
    "5 active steps; 0 rejected rows",
  );
  await page
    .getByRole("button", { name: "Undo last step", exact: true })
    .click();
  await operation.selectOption("date");
  await field.selectOption("date");
  await expect(preview).toBeDisabled();
  const discard = panel
    .locator("label")
    .filter({ hasText: "I confirm discarding" })
    .locator("input");
  await discard.check();
  await panel
    .getByRole("combobox", { name: "Custom source date format", exact: true })
    .selectOption("MM/DD/YYYY");
  await expect(discard).not.toBeChecked();
  await discard.check();
  await preview.click();
  await expect(
    page.getByRole("button", { name: "Redo next step", exact: true }),
  ).toBeEnabled();
  await apply.click();
  await expect(
    page.getByRole("button", { name: "Redo next step", exact: true }),
  ).toBeDisabled();
  await expect(page.getByRole("status")).toContainText(
    "5 active steps; 0 rejected rows",
  );
  await panel.scrollIntoViewIfNeeded();
  await panel.screenshot({
    path: `/tmp/importdesk-step-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await panel.screenshot({
    path: `/tmp/importdesk-step-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (browserName !== "firefox")
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  const saved = page.locator('[aria-labelledby="saved-session-heading"]');
  await saved
    .locator("label")
    .filter({ hasText: "I allow saving" })
    .locator("input")
    .check();
  await saved
    .getByRole("button", { name: "Prepare session save", exact: true })
    .click();
  await saved
    .getByRole("button", { name: "Save prepared session", exact: true })
    .click();
  await expect(saved).toContainText("Save completed");
  await page.context().setOffline(false);
  await page.reload();
  await expect
    .poll(async () => page.workers()[0]?.evaluate(() => typeof self.onmessage))
    .toBe("function");
  await page.context().setOffline(true);
  await saved
    .getByRole("button", { name: "Inspect saved session", exact: true })
    .click();
  await expect(saved).toContainText("5 active steps");
  await saved
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await saved
    .getByRole("button", { name: "Reopen saved session", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("5 active steps");
  await page
    .getByRole("button", { name: "Prepare export for review", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download accepted CSV (3 rows)", exact: true })
    .click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain(
    '"000001","1.234567890123456789","Ready","","2026-01-02"',
  );
  expect(csv).toContain('"000002","2.75","Ready","","2026-02-03"');
  expect(csv).toContain('"000003","2.50","Ready","","2026-04-05"');
  await imported
    .getByRole("button", {
      name: "Prepare custom recipe download",
      exact: true,
    })
    .click();
  const recipeDownload = page.waitForEvent("download");
  await imported
    .getByRole("link", { name: "Download custom recipe JSON", exact: true })
    .click();
  const recipeBytes = await readFile((await (await recipeDownload).path())!);
  expect(JSON.parse(recipeBytes.toString()).steps).toHaveLength(5);
  await page
    .getByLabel("Choose custom destination recipe JSON", { exact: true })
    .setInputFiles({
      name: "authored.json",
      mimeType: "application/json",
      buffer: recipeBytes,
    });
  await imported
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await imported
    .getByRole("button", {
      name: "Preview custom recipe replacement",
      exact: true,
    })
    .click();
  await expect(apply).toHaveCount(0);
  await imported
    .getByRole("button", { name: "Replace with 5 recipe steps", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Prepare export for review", exact: true })
    .click();
  const replayDownload = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download accepted CSV (3 rows)", exact: true })
    .click();
  expect(await readFile((await (await replayDownload).path())!, "utf8")).toBe(
    csv,
  );
  expect(payloads).toEqual([]);
  expect(errors).toEqual([]);
});
