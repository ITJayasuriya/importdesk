import Papa from "papaparse";
import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("custom duplicate review spans pages, excludes exact members and replays downloaded choices offline", async ({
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
    name: "duplicates.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "serial,cost,status\n" +
        Array.from({ length: 55 }, (_, i) => `000123,${i}.00,Ready`).join("\n"),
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
  await expect(page.getByRole("status")).toContainText("55 source rows ready");
  const recipe = JSON.parse(
    await readFile("fixtures/parts-recipe.json", "utf8"),
  );
  recipe.steps = [];
  await page
    .getByLabel("Choose custom destination recipe JSON", { exact: true })
    .setInputFiles({
      name: "parts.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(recipe)),
    });
  const imported = page.locator('[aria-labelledby="custom-recipe-heading"]');
  await imported
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await page.context().setOffline(true);
  await imported
    .getByRole("button", {
      name: "Preview custom recipe replacement",
      exact: true,
    })
    .click();
  await imported
    .getByRole("button", { name: "Replace with 0 recipe steps", exact: true })
    .click();
  const panel = page.locator('[aria-labelledby="custom-duplicates-heading"]');
  const field = panel.getByRole("combobox", {
    name: "Unique destination field",
    exact: true,
  });
  await expect(field.locator("option")).not.toContainText(["Cost", "Status"]);
  await field.selectOption("serial");
  await panel
    .getByRole("button", { name: "Review duplicate rows", exact: true })
    .click();
  await expect(panel).toContainText("55 unresolved members across 1 group");
  await panel
    .getByRole("button", { name: "Next duplicate page", exact: true })
    .click();
  await expect(panel).toContainText("Page 2 of 2");
  const select = panel.getByRole("button", {
    name: "Preview retaining line 56",
    exact: true,
  });
  await select.click();
  await expect(
    page.locator("#custom-duplicates-preview-heading"),
  ).toBeFocused();
  const apply = panel.getByRole("button", {
    name: "Retain line 56 and exclude 54 rows",
    exact: true,
  });
  await expect(apply).toBeEnabled();
  await field.selectOption("");
  await expect(apply).toHaveCount(0);
  await field.selectOption("serial");
  await panel
    .getByRole("button", { name: "Review duplicate rows", exact: true })
    .click();
  await panel
    .getByRole("button", { name: "Next duplicate page", exact: true })
    .click();
  await select.click();
  await panel.screenshot({
    path: `/tmp/importdesk-duplicates-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await panel.screenshot({
    path: `/tmp/importdesk-duplicates-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (browserName !== "firefox")
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#custom-duplicates-heading")).toBeFocused();
  await expect(page.getByRole("status")).toContainText(
    "1 active steps; 54 rejected rows",
  );
  await page
    .getByRole("button", { name: "Undo last step", exact: true })
    .click();
  await field.selectOption("serial");
  await panel
    .getByRole("button", { name: "Review duplicate rows", exact: true })
    .click();
  await expect(
    panel.getByRole("button", {
      name: "Preview retaining line 2",
      exact: true,
    }),
  ).toBeDisabled();
  await panel
    .locator("label")
    .filter({ hasText: "I confirm discarding" })
    .locator("input")
    .check();
  await panel
    .getByRole("button", { name: "Review duplicate rows", exact: true })
    .click();
  await panel
    .getByRole("button", { name: "Preview retaining line 2", exact: true })
    .click();
  await panel
    .getByRole("button", {
      name: "Retain line 2 and exclude 54 rows",
      exact: true,
    })
    .click();
  await expect(
    page.getByRole("button", { name: "Redo next step", exact: true }),
  ).toBeDisabled();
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
  await saved
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await saved
    .getByRole("button", { name: "Reopen saved session", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("1 active steps");
  await page
    .locator("label")
    .filter({ hasText: "Export accepted rows plus" })
    .locator("input")
    .check();
  await page
    .getByRole("button", { name: "Prepare export for review", exact: true })
    .click();
  const download = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download accepted CSV (1 row)", exact: true })
    .click();
  const csv = await readFile((await (await download).path())!, "utf8");
  expect(csv).toContain('"000123","0.00","Ready"');
  const rejectedDownload = page.waitForEvent("download");
  await page
    .getByRole("link", {
      name: "Download rejected report (54 rows)",
      exact: true,
    })
    .click();
  const rejectedRows = Papa.parse<string[]>(
    await readFile((await (await rejectedDownload).path())!, "utf8"),
    { skipEmptyLines: true },
  ).data;
  expect(rejectedRows).toHaveLength(55);
  expect(
    rejectedRows
      .slice(1)
      .every((row) => row[2]?.includes("DUPLICATE_EXCLUDED")),
  ).toBe(true);
  expect(JSON.parse(rejectedRows[1]![3]!)).toEqual(["000123", "1.00", "Ready"]);
  expect(JSON.parse(rejectedRows.at(-1)![3]!)).toEqual([
    "000123",
    "54.00",
    "Ready",
  ]);
  await imported
    .getByRole("button", {
      name: "Prepare custom recipe download",
      exact: true,
    })
    .click();
  const downloaded = page.waitForEvent("download");
  await imported
    .getByRole("link", { name: "Download custom recipe JSON", exact: true })
    .click();
  const bytes = await readFile((await (await downloaded).path())!);
  const authored = JSON.parse(bytes.toString());
  expect(authored.steps[0].excludedRowIds).toHaveLength(54);
  expect(authored.steps[0].retainedRowId).toBe("row:1");
  await page
    .getByLabel("Choose custom destination recipe JSON", { exact: true })
    .setInputFiles({
      name: "authored.json",
      mimeType: "application/json",
      buffer: bytes,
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
  await imported
    .getByRole("button", { name: "Replace with 1 recipe steps", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Custom destination updated: 1 active steps; 54 rejected rows",
  );
  await page
    .locator("label")
    .filter({ hasText: "Export accepted rows plus" })
    .locator("input")
    .check();
  await page
    .getByRole("button", { name: "Prepare export for review", exact: true })
    .click();
  const replay = page.waitForEvent("download");
  await page
    .getByRole("link", { name: "Download accepted CSV (1 row)", exact: true })
    .click();
  expect(await readFile((await (await replay).path())!, "utf8")).toBe(csv);
  expect(payloads).toEqual([]);
  expect(errors).toEqual([]);
});
