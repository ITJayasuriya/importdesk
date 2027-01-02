import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test("every filtered issue is reachable offline with stable identity and repair provenance", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData()) payloads.push(r.url());
  });
  await page.goto("/");
  await page.locator('input[type="file"][accept*=".csv"]').setInputFiles({
    name: "issues.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "asset_id,label,category,location,inspection_date,quantity\n" +
        Array.from(
          { length: 101 },
          (_, i) => `000${i},"Two\nlines",x,x,01/02/2026,bad`,
        ).join("\n"),
    ),
  });
  await page
    .locator("label")
    .filter({ hasText: "I confirm the delimiter" })
    .locator("input")
    .check();
  await page.getByText("Import source preview", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "101 source rows ready",
  );
  await page
    .locator("label")
    .filter({ hasText: "I confirm all inventory" })
    .locator("input")
    .check();
  await page.getByText("Check inventory values", { exact: true }).click();
  await expect(page.locator("#issues-heading")).toBeVisible();
  await page.context().setOffline(true);
  await page.getByText("Browse matching issues", { exact: true }).click();
  const issues = page.locator('[aria-label="All inventory issues"]');
  await expect(issues.locator("tbody tr")).toHaveCount(50);
  await expect(page.locator('[aria-label="Issue pages"]')).toContainText(
    "Page 1 of 5",
  );
  await page.locator("#issue-field").selectOption("quantity");
  await expect(issues).toHaveCount(0);
  await page.locator("#issue-code").selectOption("INTEGER_FORMAT");
  await page.getByText("Browse matching issues", { exact: true }).click();
  await expect(page.locator('[role="status"]')).toContainText(
    "101 matching issues",
  );
  await expect(page.locator("#issues-heading")).toBeFocused();
  const next = page.getByText("Next issue page", { exact: true });
  await next.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[aria-label="Issue pages"]')).toContainText(
    "Page 2 of 3",
  );
  await expect(page.locator("#issues-heading")).toBeFocused();
  await next.click();
  await expect(issues.locator("tbody tr")).toHaveCount(1);
  await expect(issues).toContainText("row:101");
  await expect(issues).toContainText("202");
  await expect(next).toBeDisabled();
  await page.locator("#issues-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/issues-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.locator("#issues-heading").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: `test-results/issues-${browserName}-mobile.png`,
  });
  await page.locator('[aria-labelledby="issues-heading"]').screenshot({
    path: `test-results/issues-${browserName}-mobile-section.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page.locator("#repair-operation").selectOption("set-cell");
  await page.locator("#repair-field").selectOption("quantity");
  await page.locator("#repair-record").fill("101");
  await page.locator("#repair-value").fill("1.5");
  await page.getByText("Preview cell edit", { exact: true }).click();
  await page.getByText("Apply 1 replacements", { exact: true }).click();
  await expect(issues).toHaveCount(0);
  await page.locator("#issue-field").selectOption("quantity");
  await page.getByText("Browse matching issues", { exact: true }).click();
  await next.click();
  await expect(page.locator('[role="status"]')).toContainText(
    "Issue page 2 ready",
  );
  await next.click();
  await expect(issues).toContainText("1.5");
  await expect(issues).toContainText("bad");
  await page.getByText("Undo last step", { exact: true }).click();
  await expect(issues).toHaveCount(0);
  await page.locator("#issue-field").selectOption("label");
  await page.locator("#issue-code").selectOption("DATE_FORMAT");
  await page.getByText("Browse matching issues", { exact: true }).click();
  await expect(
    page.getByText("No issues match these filters.", { exact: true }),
  ).toBeVisible();
  expect(payloads).toEqual([]);
});
