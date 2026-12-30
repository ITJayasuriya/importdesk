import { readFile } from "node:fs/promises";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("explicit diagnostic downloads exclude private file content and messages, refresh error codes and release old links offline", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.postData() || !["GET", "HEAD"].includes(request.method()))
      payloads.push(request.url());
  });
  await page.goto("/");
  const panel = page.locator('[aria-labelledby="diagnostics-heading"]');
  const prepare = panel.getByRole("button", {
    name: "Prepare diagnostic report",
    exact: true,
  });
  const link = panel.getByRole("link", {
    name: "Download diagnostic JSON",
    exact: true,
  });
  await expect(link).toHaveCount(0);
  const importCsv = async (csv: string, replacing = false) => {
    await page.getByLabel("Choose CSV", { exact: true }).setInputFiles({
      name: "private-filename.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await page
      .locator("label")
      .filter({ hasText: "I confirm the delimiter" })
      .locator("input")
      .check();
    if (replacing)
      await page
        .getByRole("checkbox", { name: "I understand importing replaces" })
        .check();
    await page
      .getByRole("button", { name: "Import source preview", exact: true })
      .click();
  };
  await importCsv("private-header\nprivate-cell");
  await expect(page.getByRole("status")).toContainText("1 source rows ready");
  await page.context().setOffline(true);
  await prepare.focus();
  await page.keyboard.press("Enter");
  await expect(
    panel.getByRole("heading", {
      name: "Inspect diagnostic JSON",
      exact: true,
    }),
  ).toBeFocused();
  const downloadReport = async () => {
    const downloading = page.waitForEvent("download");
    await link.click();
    const file = await downloading;
    expect(file.suggestedFilename()).toBe("importdesk-diagnostics-v1.json");
    const text = await readFile((await file.path())!, "utf8");
    expect(text).toBe(await panel.locator("pre").textContent());
    expect(text).not.toContain("private-");
    return JSON.parse(text);
  };
  const first = await downloadReport();
  expect(first.errorCode).toBe("NONE");
  expect(first.buildRevision).toMatch(/^[a-f0-9]{12}$/);
  await expect(page.locator("footer")).toContainText(first.buildRevision);
  expect(Object.keys(first)).toEqual([
    "version",
    "application",
    "buildRevision",
    "formats",
    "limits",
    "capabilities",
    "errorCode",
  ]);
  expect(first.capabilities).toEqual({
    worker: true,
    indexedDB: true,
    webLocks: true,
    secureContext: true,
  });
  const oldUrl = (await link.getAttribute("href"))!;
  await prepare.click();
  await expect(link).not.toHaveAttribute("href", oldUrl);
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
  await importCsv('private-header\n"private-unclosed', true);
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(link).toHaveCount(0);
  await prepare.click();
  const failed = await downloadReport();
  expect(failed.errorCode).toBe("CSV");
  expect(failed).toEqual({ ...first, errorCode: "CSV" });
  await expect(
    page.locator('[aria-label="Scrollable source table"]'),
  ).toContainText("private-cell");
  await panel.screenshot({
    path: `/tmp/importdesk-diagnostics-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await panel.screenshot({
    path: `/tmp/importdesk-diagnostics-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.context().setOffline(false);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.context().setOffline(true);
  expect(
    await page.evaluate(async () => ({
      local: localStorage.length,
      databases: (await indexedDB.databases()).length,
    })),
  ).toEqual({ local: 0, databases: 0 });
  expect(payloads).toEqual([]);
  expect(errors).toEqual([]);
});
