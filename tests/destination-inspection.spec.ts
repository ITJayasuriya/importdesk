import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("custom schema rules require confirmation and inspect bounded exact original values offline", async ({
  page,
  browserName,
}) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  const payloads: string[] = [];
  page.on("request", (request) => {
    if (request.postData()) payloads.push(request.url());
  });
  await page.goto("/");
  await page.getByLabel("Choose CSV", { exact: true }).setInputFiles({
    name: "parts.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "serial,cost,status\n" +
        Array.from({ length: 101 }, (_, i) => `000${i},bad,ready`).join("\n"),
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
  await expect(page.getByRole("status")).toContainText("101 source rows ready");
  const panel = page.locator('[aria-labelledby="destination-heading"]');
  const schema = JSON.parse(
    await readFile(
      new URL("../fixtures/parts-schema.json", import.meta.url),
      "utf8",
    ),
  );
  const file = (text: string) => ({
    name: "parts.json",
    mimeType: "application/json",
    buffer: Buffer.from(text),
  });
  await page
    .getByLabel("Choose destination schema JSON")
    .setInputFiles(file(JSON.stringify(schema)));
  await expect(panel).toContainText('allowed: "Ready"');
  const schemaLink = panel.getByRole("link", {
    name: "Download destination schema JSON",
    exact: true,
  });
  const oldSchemaUrl = (await schemaLink.getAttribute("href"))!;
  const downloadEvent = page.waitForEvent("download");
  await schemaLink.click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("parts-schema.json");
  const downloaded = await readFile((await download.path())!, "utf8");
  expect(JSON.parse(downloaded)).toEqual(schema);

  const inspect = panel.getByRole("button", {
    name: "Inspect destination values",
    exact: true,
  });
  await expect(inspect).toBeDisabled();
  const consent = panel
    .locator("label")
    .filter({ hasText: "I confirm the custom destination" })
    .locator("input");
  await consent.check();
  await page.context().setOffline(true);
  await inspect.click();
  await expect(page.getByRole("status")).toContainText("202 issues");
  const issues = panel.locator('[aria-label="All Parts issues"]');
  await expect(issues.locator("tbody tr")).toHaveCount(50);
  await panel.locator("#destination-issue-field").selectOption("cost");
  await panel.locator("#destination-issue-code").selectOption("DECIMAL_FORMAT");
  await panel
    .getByRole("button", { name: "Browse matching issues", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("101 issues");
  const next = panel.getByRole("button", {
    name: "Next issue page",
    exact: true,
  });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(panel.locator("#destination-issues-heading")).toBeFocused();
  await next.click();
  await expect(issues.locator("tbody tr")).toHaveCount(1);
  await expect(issues).toContainText("row:101");
  await expect(next).toBeDisabled();
  await panel.scrollIntoViewIfNeeded();
  await panel.screenshot({
    path: `test-results/destination-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await panel.screenshot({
    path: `test-results/destination-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.context().setOffline(false);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.context().setOffline(true);
  await panel.locator("#destination-cost").selectOption("0");
  await expect(consent).not.toBeChecked();
  await expect(issues).toHaveCount(0);
  await expect(inspect).toBeDisabled();
  await expect(panel).toContainText("source column is mapped more than once");
  await page
    .getByLabel("Choose destination schema JSON")
    .setInputFiles(file('{"version":99}'));
  const error = panel.getByRole("alert");
  await expect(error).toBeFocused();
  await expect(error).toContainText("Schema version");
  await expect(inspect).toHaveCount(0);
  await expect(schemaLink).toHaveCount(0);
  expect(
    await page.evaluate(async (url) => {
      try {
        await fetch(url);
        return false;
      } catch {
        return true;
      }
    }, oldSchemaUrl),
  ).toBe(true);

  await page
    .getByLabel("Choose destination schema JSON")
    .setInputFiles(file(downloaded));
  await expect(error).toHaveCount(0);
  await expect(inspect).toBeDisabled();
  await expect(
    page.locator('[aria-label="Scrollable source table"]'),
  ).toContainText("0000");
  expect(
    await page.evaluate(async () => ({
      local: localStorage.length,
      databases: (await indexedDB.databases()).length,
    })),
  ).toEqual({ local: 0, databases: 0 });
  expect(payloads).toEqual([]);
  expect(pageErrors).toEqual([]);
});
