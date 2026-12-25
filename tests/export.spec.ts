import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFile } from "node:fs/promises";
import Papa from "papaparse";

test("offline export requires consent, downloads roundtrip strings and invalidates old links", async ({
  page,
}) => {
  const errors: string[] = [];
  const payloads: string[] = [];
  await page.addInitScript(() => {
    const original = URL.revokeObjectURL;
    Object.assign(window, { revokedExports: [] as string[] });
    URL.revokeObjectURL = (url) => {
      (window as unknown as { revokedExports: string[] }).revokedExports.push(
        url,
      );
      original.call(URL, url);
    };
  });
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
  const prepare = page.getByRole("button", {
    name: "Prepare export for review",
  });
  await expect(prepare).toBeDisabled();
  await page.getByRole("checkbox", { name: "Export accepted rows" }).check();
  await prepare.focus();
  await page.keyboard.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Export receipt", exact: true }),
  ).toBeFocused();
  await expect(
    page.getByText("5 source rows = 1 accepted + 4 rejected", { exact: false }),
  ).toBeVisible();
  const acceptedLink = page.getByRole("link", {
    name: "Download accepted CSV",
  });
  const oldUrl = await acceptedLink.getAttribute("href");
  const acceptedEvent = page.waitForEvent("download");
  await acceptedLink.click();
  const accepted = await acceptedEvent;
  const clean = Papa.parse<string[]>(
    await readFile((await accepted.path())!, "utf8"),
    { skipEmptyLines: true },
  ).data;
  expect(clean).toHaveLength(2);
  expect(clean[1]![0]).toBe("000126");
  expect(clean[1]![1]).toMatch(/^'=HYPERLINK/);
  const rejectedEvent = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download rejected report" }).click();
  const rejected = await rejectedEvent;
  const report = Papa.parse<string[]>(
    await readFile((await rejected.path())!, "utf8"),
    { skipEmptyLines: true },
  ).data;
  expect(report).toHaveLength(5);
  expect(report[1]![2]).toContain("DUPLICATE_ID");
  expect(JSON.parse(report[1]![3]!)[0]).toBe("000123");
  const receiptEvent = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download receipt JSON" }).click();
  const receiptDownload = await receiptEvent;
  const receipt = JSON.parse(
    await readFile((await receiptDownload.path())!, "utf8"),
  );
  expect(receipt.snapshot).toMatchObject({
    version: 1,
    revision: 0,
    destination: { id: "inventory-v1" },
    recipe: {
      schema: "inventory-v1",
      steps: [],
      source: { digest: expect.stringMatching(/^[a-f0-9]{64}$/) },
    },
  });
  await page
    .getByRole("combobox", { name: "CSV safety mode" })
    .selectOption("raw");
  await expect(acceptedLink).toHaveCount(0);
  expect(
    await page.evaluate(
      () => (window as unknown as { revokedExports: string[] }).revokedExports,
    ),
  ).toContain(oldUrl);
  await expect(prepare).toBeDisabled();
  await page.getByRole("checkbox", { name: "I understand raw CSV" }).check();
  await prepare.click();
  await expect(acceptedLink).toBeVisible();
  await page
    .getByRole("textbox", { name: "Replacement value", exact: true })
    .fill("Spare stool");
  // Any worker command invalidates the downloadable result.
  await page.getByRole("button", { name: "Preview replacement" }).click();
  await expect(acceptedLink).toHaveCount(0);
  await prepare.click();
  await expect(acceptedLink).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await page
    .getByRole("heading", { name: "6. Review export" })
    .scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/export-desktop.png" });
  await page.setViewportSize({ width: 360, height: 800 });
  await page
    .getByRole("heading", { name: "6. Review export" })
    .scrollIntoViewIfNeeded();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page
    .locator('[aria-labelledby="export-heading"]')
    .screenshot({ path: "test-results/export-mobile.png" });
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(errors).toEqual([]);
  expect(payloads).toEqual([]);
});

test("repair then full raw export preserves identifiers and quoted values without a rejected row", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("button", { name: "Choose CSV", exact: true })
    .setInputFiles({
      name: "synthetic.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        'asset_id,label,category,location,inspection_date,quantity\n0001,,gear,Hall,01/02/2026,-1\n0002,"Quoted ""label""",gear,Hall,2026-02-01,2',
      ),
    });
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.getByRole("status")).toContainText("2 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page.getByRole("button", { name: "Check inventory values" }).click();
  await expect(page.getByRole("status")).toContainText("1 rows need attention");
  await page.context().setOffline(true);
  await page
    .getByRole("textbox", { name: "Replacement value", exact: true })
    .fill("Spare stool");
  await page.getByRole("button", { name: "Preview replacement" }).click();
  await page.getByRole("button", { name: "Apply 1 replacements" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 1 rows",
  );
  await page
    .getByRole("combobox", { name: "Repair operation" })
    .selectOption("date");
  await page.getByRole("button", { name: "Preview date conversion" }).click();
  await page.getByRole("button", { name: "Apply 1 replacements" }).click();
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 0 rows",
  );
  await page
    .getByRole("combobox", { name: "CSV safety mode" })
    .selectOption("raw");
  await page.getByRole("checkbox", { name: "I understand raw CSV" }).check();
  await expect(
    page.getByRole("checkbox", { name: "Export accepted rows" }),
  ).not.toBeChecked();
  await page.getByRole("button", { name: "Prepare export for review" }).click();
  await expect(
    page.getByText("Revision 2 · 2 source rows = 2 accepted + 0 rejected.", {
      exact: false,
    }),
  ).toBeVisible();
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("link", { name: "Download accepted CSV" }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe("inventory-r2-raw.csv");
  const rows = Papa.parse<string[]>(
    await readFile((await download.path())!, "utf8"),
    { skipEmptyLines: true },
  ).data;
  expect(rows.slice(1)).toEqual([
    ["0001", "Spare stool", "gear", "Hall", "2026-02-01", "-1"],
    ["0002", 'Quoted "label"', "gear", "Hall", "2026-02-01", "2"],
  ]);
  await page
    .getByRole("combobox", { name: "Label", exact: true })
    .selectOption("2");
  await expect(
    page.getByRole("link", { name: "Download accepted CSV" }),
  ).toHaveCount(0);
});
