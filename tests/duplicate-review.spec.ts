import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import Papa from "papaparse";

test("sample repairs and explicit duplicate choice conserve every row offline", async ({
  page,
}) => {
  const errors: string[] = [];
  const payloads: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (request.postData()) payloads.push(request.url());
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
  await page.context().setOffline(true);
  await page
    .getByRole("textbox", { name: "Replacement value", exact: true })
    .fill("Spare stool");
  await page.getByRole("button", { name: "Preview replacement" }).click();
  await page.getByRole("button", { name: "Apply 1 replacements" }).click();
  await page
    .getByRole("combobox", { name: "Repair operation" })
    .selectOption("date");
  await page.getByRole("button", { name: "Preview date conversion" }).click();
  await page.getByRole("button", { name: "Apply 1 replacements" }).click();
  await page.getByRole("button", { name: "Review duplicate rows" }).click();
  const members = page.locator('[aria-label="Unresolved duplicate members"]');
  await expect(
    members.getByRole("cell", { name: "000123", exact: true }),
  ).toHaveCount(2);
  await page
    .getByRole("button", { name: "Preview retaining line 2", exact: true })
    .focus();
  await page.keyboard.press("Enter");
  await expect(page.locator('[aria-label="Row to retain"]')).toContainText(
    "Folding chair",
  );
  await expect(page.locator('[aria-label="Rows to exclude"]')).toContainText(
    "Spare chair",
  );
  const apply = page.getByRole("button", {
    name: "Retain line 2 and exclude 1 row",
    exact: true,
  });
  // Another worker command consumes the preview without applying it.
  await page.getByRole("button", { name: "Review duplicate rows" }).click();
  await expect(apply).toHaveCount(0);
  await page
    .getByRole("button", { name: "Preview retaining line 2", exact: true })
    .click();
  await page
    .getByRole("heading", { name: "Inspect retained and excluded rows" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/duplicates-desktop.png" });
  await page.setViewportSize({ width: 360, height: 800 });
  await page
    .getByRole("heading", { name: "Inspect retained and excluded rows" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/duplicates-mobile.png" });
  await apply.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/duplicates-mobile-apply.png" });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await apply.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 1 rows",
  );
  await expect(
    page.getByRole("heading", { name: "4. Repair mapped values" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Review duplicate rows" }).click();
  await expect(
    page.getByText("No unresolved duplicate identifiers."),
  ).toBeVisible();
  await expect(
    page
      .locator('[aria-label="Scrollable source table"]')
      .getByRole("cell", { name: "000123", exact: true }),
  ).toHaveCount(2);
  const prepare = page.getByRole("button", {
    name: "Prepare export for review",
  });
  await expect(prepare).toBeDisabled();
  await page.getByRole("checkbox", { name: "Export accepted rows" }).check();
  await prepare.click();
  await expect(
    page.getByText("5 source rows = 4 accepted + 1 rejected", { exact: false }),
  ).toBeVisible();
  for (const [name, count] of [
    ["Download accepted CSV", 5],
    ["Download rejected report", 2],
  ] as const) {
    const event = page.waitForEvent("download");
    await page.getByRole("link", { name }).click();
    const download = await event;
    const rows = Papa.parse<string[]>(
      await readFile((await download.path())!, "utf8"),
      { skipEmptyLines: true },
    ).data;
    expect(rows).toHaveLength(count);
    if (count === 5) {
      expect(rows[1]![0]).toBe("000123");
      expect(rows[2]![4]).toBe("2026-02-01");
      expect(rows[3]![1]).toBe("Spare stool");
    } else {
      expect(rows[1]![2]).toContain("DUPLICATE_EXCLUDED");
      expect(JSON.parse(rows[1]![3]!)).toEqual([
        "000123",
        "Spare chair",
        "furniture",
        "Hall B",
        "2026-11-01",
        "1",
      ]);
    }
  }
  expect(errors).toEqual([]);
  expect(payloads).toEqual([]);
});

test("duplicate pages reach members beyond the bounded examples and mapping edits invalidate choices", async ({
  page,
}) => {
  await page.goto("/");
  const csv =
    "Asset ID,Label,Category,Location,Inspection Date,Quantity\n" +
    Array.from(
      { length: 101 },
      (_, i) => `0001,Item ${i},equipment,Store,2026-11-01,1`,
    ).join("\n");
  await page.getByLabel("Choose CSV").setInputFiles({
    name: "duplicates.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv),
  });
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("101 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await page.getByRole("button", { name: "Review duplicate rows" }).click();
  const next = page.getByRole("button", { name: "Next duplicate page" });
  await next.click();
  await expect(
    page.getByRole("button", {
      name: "Preview retaining line 52",
      exact: true,
    }),
  ).toBeVisible();
  await next.click();
  await expect(next).toBeDisabled();
  await page
    .getByRole("button", { name: "Preview retaining line 102", exact: true })
    .click();
  await expect(
    page.getByText("100 rows will be excluded", { exact: false }),
  ).toBeVisible();
  await expect(
    page.locator('[aria-label="Rows to exclude"]').locator("tbody tr"),
  ).toHaveCount(50);
  // Mapping edits unmount all repair controls and discard any outstanding preview.
  await page
    .getByRole("checkbox", { name: "I confirm all inventory" })
    .uncheck();
  // Confirmation alone is not a mapping edit: change the source column itself.
  await page.locator('select[id="mapping-asset_id"]').selectOption("1");
  await expect(
    page.getByRole("button", { name: "Retain line 102 and exclude 100 rows" }),
  ).toHaveCount(0);
});
