import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";

test("operator explicitly saves, backs up, reopens redo history and clears without losing open rows", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  await page.goto("/");
  const panel = page.locator(
    'section[aria-labelledby="saved-session-heading"]',
  );
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await expect(
    panel.getByText("Save prepared session", { exact: true }),
  ).toBeDisabled();
  await page.getByText("Try inventory sample", { exact: true }).click();
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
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
  await page.locator("#repair-value").fill("Spare stool");
  await page.getByText("Preview replacement", { exact: true }).click();
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await page.getByText("Undo last step", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText("1 redo steps");
  await panel
    .locator("label")
    .filter({ hasText: "I allow saving" })
    .locator("input")
    .check();
  await page.context().setOffline(true);
  await panel.getByText("Prepare session save", { exact: true }).click();
  await expect(
    panel.getByText("Save prepared session", { exact: true }),
  ).toBeEnabled();
  const download = page.waitForEvent("download");
  await panel.getByText("Download original backup", { exact: true }).click();
  expect(await readFile((await (await download).path())!, "utf8")).toBe(
    await readFile("fixtures/inventory.csv", "utf8"),
  );
  const recipeDownload = page.waitForEvent("download");
  await panel
    .getByText("Download full history recipe", { exact: true })
    .click();
  const recipe = JSON.parse(
    await readFile((await (await recipeDownload).path())!, "utf8"),
  );
  expect(recipe.steps).toHaveLength(1);
  // Another tab can hold the origin-wide lock while this explicit save waits.
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        void navigator.locks.request("importdesk-saved-session", async () => {
          await new Promise<void>((release) => {
            Object.assign(window, { releaseSaveLock: release });
            resolve();
          });
        });
      }),
  );
  await panel.getByText("Save prepared session", { exact: true }).click();
  await expect(
    panel.getByText("Save prepared session", { exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Cancel processing", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Try inventory sample" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("checkbox", { name: "I understand restarting" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Restart processing", exact: true }),
  ).toBeDisabled();
  await page.evaluate(() =>
    (window as unknown as { releaseSaveLock: () => void }).releaseSaveLock(),
  );
  await expect(panel).toContainText("Save completed");
  await page.getByText("Prepare recipe download", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText("Recipe ready");
  await expect(
    panel.getByText("Save prepared session", { exact: true }),
  ).toBeDisabled();
  await page.context().setOffline(false);
  await page.reload();
  await expect
    .poll(async () => page.workers()[0]?.evaluate(() => typeof self.onmessage))
    .toBe("function");
  await page.context().setOffline(true);
  await panel.getByText("Inspect saved session", { exact: true }).click();
  await expect(panel).toContainText("0 active steps · 1 redo steps");
  await expect(
    panel.getByText("Reopen saved session", { exact: true }),
  ).toBeDisabled();
  await panel
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await panel.getByText("Reopen saved session", { exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[role="status"]')).toContainText(
    "Saved session reopened: 5 rows; 0 active steps; 1 redo steps",
  );
  await expect(page.locator("#saved-session-heading")).toBeFocused();
  await expect(
    page.locator("table").first().getByText("000123", { exact: true }),
  ).toHaveCount(2);
  await expect(page.locator("table").first()).toContainText("01/02/2026");
  await page.getByText("Redo next step", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "1 active steps; 3 rejected rows",
  );
  await panel
    .locator("label")
    .filter({ hasText: "I confirm deleting" })
    .locator("input")
    .check();
  await panel.getByText("Delete saved session", { exact: true }).click();
  await expect(panel).toContainText("Saved copy deleted");
  await expect(page.locator("#source-heading")).toBeVisible();
  await panel.getByText("Inspect saved session", { exact: true }).click();
  await expect(panel).toContainText("No saved session was found");
  if (browserName !== "firefox")
    expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await panel.screenshot({
    path: `/tmp/importdesk-session-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await panel.scrollIntoViewIfNeeded();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await panel.screenshot({
    path: `/tmp/importdesk-session-${browserName}-mobile.png`,
  });
  expect(payloads).toEqual([]);
});

test("quota failure preserves the saved copy and corrupt data stays available for explicit recovery", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByText("Try inventory sample", { exact: true }).click();
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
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
  const panel = page.locator(
    'section[aria-labelledby="saved-session-heading"]',
  );
  await panel
    .locator("label")
    .filter({ hasText: "I allow saving" })
    .locator("input")
    .check();
  await panel.getByText("Prepare session save", { exact: true }).click();
  await expect(
    panel.getByText("Save prepared session", { exact: true }),
  ).toBeEnabled();
  await panel.getByText("Save prepared session", { exact: true }).click();
  await expect(panel).toContainText("Save completed");
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () {
      throw new DOMException("Injected full disk", "QuotaExceededError");
    };
  });
  await panel.getByText("Save prepared session", { exact: true }).click();
  await expect(panel.locator('[role="alert"]')).toContainText(
    "Device storage is full",
  );
  await expect(panel.locator('[role="alert"]')).toBeFocused();
  await expect(page.locator("#source-heading")).toBeVisible();
  await page.reload();
  await panel.getByText("Inspect saved session", { exact: true }).click();
  await expect(panel).toContainText("Saved copy validated");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("importdesk-sessions");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const tx = db.transaction("sessions", "readwrite");
        const table = tx.objectStore("sessions");
        const read = table.get("current");
        read.onsuccess = () =>
          table.put({
            ...read.result,
            snapshot: { ...read.result.snapshot, version: 99 },
          });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
  });
  await panel.getByText("Inspect saved session", { exact: true }).click();
  await expect(panel).toContainText("Saved data is unreadable or unsupported");
  await expect(
    panel.getByText("Reopen saved session", { exact: true }),
  ).toHaveCount(0);
  await panel
    .getByText("Prepare unreadable copy backup", { exact: true })
    .click();
  const download = page.waitForEvent("download");
  await panel
    .getByText("Download recovered original bytes", { exact: true })
    .click();
  expect(await readFile((await (await download).path())!, "utf8")).toBe(
    await readFile("fixtures/inventory.csv", "utf8"),
  );
  await panel.getByText("Inspect saved session", { exact: true }).click();
  await expect(panel).toContainText("Saved data is unreadable or unsupported");
  await page.evaluate(() =>
    Object.defineProperty(navigator, "locks", {
      value: undefined,
      configurable: true,
    }),
  );
  await panel.getByText("Inspect saved session", { exact: true }).click();
  await expect(panel.locator('[role="alert"]')).toContainText(
    "cannot coordinate saved sessions safely",
  );
  await expect(panel.locator('[role="alert"]')).toBeFocused();
});
