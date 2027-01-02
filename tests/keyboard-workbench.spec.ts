import { test, expect, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
import Papa from "papaparse";
import AxeBuilder from "@axe-core/playwright";

test("sequential keyboard repairs the inventory fixture and replays its downloaded recipe offline", async ({
  page,
  browserName,
}) => {
  test.setTimeout(60_000); // Full two-import journey uses hundreds of real Tab key presses.
  const payloads: string[] = [];
  const errors: string[] = [];
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  page.on("pageerror", (e) => errors.push(e.name));
  const tab =
    browserName === "webkit" && process.platform === "darwin"
      ? "Alt+Tab"
      : "Tab";
  async function reach(target: Locator) {
    await target.waitFor();
    // Navigate toward the target without relying on browser-chrome wraparound.
    const backwards = await target.evaluate(
      (el) =>
        ((document.activeElement?.compareDocumentPosition(el) ?? 0) &
          Node.DOCUMENT_POSITION_PRECEDING) !==
        0,
    );
    const key = backwards ? `Shift+${tab}` : tab;
    const visited = new Set<string>();
    for (let i = 0; i < 160; i++) {
      const focus = await target.evaluate((el) => {
        const active = document.activeElement;
        return {
          reached: el === active,
          label:
            active?.id ||
            active?.getAttribute("href") ||
            active?.tagName ||
            "none",
        };
      });
      if (focus.reached) return;
      if (visited.size < 24) visited.add(focus.label);
      await page.keyboard.press(key);
    }
    throw new Error(
      `Sequential keyboard (${key}) could not reach ${target}; visited ${[...visited].join(", ")}`,
    );
  }
  async function activate(target: Locator) {
    await reach(target);
    await page.keyboard.press("Enter");
  }
  async function jump(id: string) {
    await activate(page.locator(`#workbench-sections a[href="#${id}"]`));
    await expect(page.locator(`#${id}`)).toBeFocused();
  }
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const consent = (text: string) =>
    page.locator("label").filter({ hasText: text }).locator("input");
  async function importSample(replacing = false) {
    await activate(button("Try inventory sample"));
    await reach(consent("I confirm the delimiter"));
    await page.keyboard.press("Space");
    if (replacing) {
      await reach(consent("I understand importing replaces"));
      await page.keyboard.press("Space");
    }
    await activate(button("Import source preview"));
    await expect(page.locator("#source-heading")).toBeFocused();
    await jump("mapping-heading");
    await reach(consent("I confirm all inventory"));
    await page.keyboard.press("Space");
    await activate(button("Check inventory values"));
    await expect(page.getByRole("status")).toContainText(
      "4 rows need attention",
    );
    await expect(page.locator("#required-heading")).toBeFocused();
  }
  async function exportCsv() {
    await jump("export-heading");
    await reach(consent("Export accepted rows plus"));
    await page.keyboard.press("Space");
    await activate(button("Prepare export for review"));
    await expect(page.locator("#receipt-heading")).toBeFocused();
    await expect(
      page.locator('[aria-labelledby="receipt-heading"]'),
    ).toContainText("5 source rows = 4 accepted + 1 rejected");
    const event = page.waitForEvent("download");
    await activate(
      page.getByRole("link", {
        name: "Download accepted CSV (4 rows)",
        exact: true,
      }),
    );
    return readFile((await (await event).path())!, "utf8");
  }
  await page.goto("/");
  await importSample();
  await page.context().setOffline(true);
  await jump("issues-heading");
  await activate(button("Browse matching issues"));
  await expect(page.locator("#issues-heading")).toBeFocused();
  await jump("repair-heading");
  await reach(page.locator("#repair-value"));
  await page.keyboard.type("Spare stool");
  await activate(button("Preview replacement"));
  await activate(button("Apply 1 replacements"));
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 3 rows",
  );
  await reach(page.locator("#repair-operation"));
  await page.keyboard.press("c");
  await page.keyboard.press("Enter");
  await expect(page.locator("#repair-operation")).toHaveValue("date");
  await activate(button("Preview date conversion"));
  await activate(button("Apply 1 replacements"));
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 2 rows",
  );
  await jump("duplicates-heading");
  await activate(button("Review duplicate rows"));
  await activate(button("Preview retaining line 2"));
  await activate(button("Retain line 2 and exclude 1 row"));
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 1 rows",
  );
  await jump("history-heading");
  await activate(button("Undo last step"));
  await expect(page.getByRole("status")).toContainText(
    "2 active steps; 1 redo steps",
  );
  await activate(button("Redo next step"));
  await expect(page.getByRole("status")).toContainText(
    "3 active steps; 0 redo steps",
  );
  const csv = await exportCsv();
  const rows = Papa.parse<string[]>(csv, { skipEmptyLines: true }).data;
  expect(rows.slice(1).map((row) => row[0])).toEqual([
    "000123",
    "000124",
    "000125",
    "000126",
  ]);
  expect(rows[2]![4]).toBe("2026-02-01");
  expect(rows[3]![1]).toBe("Spare stool");
  expect(rows[4]![1]).toMatch(/^'=HYPERLINK/);
  await jump("recipe-heading");
  await activate(button("Prepare recipe download"));
  const recipeEvent = page.waitForEvent("download");
  await activate(
    page.getByRole("link", { name: "Download recipe JSON", exact: true }),
  );
  const recipe = await readFile((await (await recipeEvent).path())!);
  expect(JSON.parse(recipe.toString()).steps).toHaveLength(3);
  await jump("import-heading");
  await importSample(true);
  await jump("recipe-heading");
  // The native OS file chooser is outside browser automation; only this selection uses its file API.
  await page.getByLabel("Choose recipe JSON", { exact: true }).setInputFiles({
    name: "replay.json",
    mimeType: "application/json",
    buffer: recipe,
  });
  await reach(consent("I understand this replaces"));
  await page.keyboard.press("Space");
  await activate(button("Preview recipe replacement"));
  await activate(button("Replace with 3 recipe steps"));
  await expect(page.getByRole("status")).toContainText(
    "Repair applied. 1 rows",
  );
  expect(await exportCsv()).toBe(csv);
  const original = page.locator('[aria-label="Scrollable source table"]');
  await expect(
    original.getByRole("cell", { name: "000123", exact: true }),
  ).toHaveCount(2);
  await expect(original).toContainText("01/02/2026");
  expect(
    await page.evaluate(async () => (await indexedDB.databases()).length),
  ).toBe(0);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  await activate(
    page.getByRole("link", { name: "Back to workbench sections", exact: true }),
  );
  await expect(page.locator("#workbench-sections")).toBeFocused();
  await page.screenshot({
    path: `/tmp/importdesk-keyboard-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await page.screenshot({
    path: `/tmp/importdesk-keyboard-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(payloads).toEqual([]);
  expect(errors).toEqual([]);
});

test("section links match mounted inventory, custom destination and restart states", async ({
  page,
}) => {
  const nav = page.locator("#workbench-sections");
  async function validLinks() {
    const ids = await nav
      .locator("a")
      .evaluateAll((links) =>
        links.map((link) => link.getAttribute("href")!.slice(1)),
      );
    for (const id of ids) {
      await expect(page.locator(`[id="${id}"]`)).toHaveCount(1);
      await expect(page.locator(`[id="${id}"]`)).toHaveAttribute(
        "tabindex",
        "-1",
      );
    }
  }
  await page.goto("/");
  await expect(nav.locator("a")).toHaveCount(3);
  await validLinks();
  await page
    .getByLabel("Choose CSV", { exact: true })
    .setInputFiles("fixtures/parts.csv");
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await expect(page.locator("#source-heading")).toBeFocused();
  await validLinks();
  await page
    .getByLabel("Choose custom destination recipe JSON", { exact: true })
    .setInputFiles("fixtures/parts-recipe.json");
  const panel = page.locator('[aria-labelledby="custom-recipe-heading"]');
  await panel
    .locator("label")
    .filter({ hasText: "I confirm replacing" })
    .locator("input")
    .check();
  await panel
    .getByRole("button", { name: "Preview custom recipe replacement" })
    .click();
  await panel
    .getByRole("button", { name: "Replace with 1 recipe steps" })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Custom destination updated",
  );
  await validLinks();
  await expect(nav.locator('[href="#mapping-heading"]')).toHaveCount(0);
  await expect(nav.locator('[href="#custom-step-heading"]')).toHaveCount(1);
  await page
    .locator("label")
    .filter({ hasText: "I understand restarting clears" })
    .locator("input")
    .check();
  await page
    .getByRole("button", { name: "Restart processing", exact: true })
    .click();
  await expect(page.locator("#import-heading")).toBeFocused();
  await expect(nav.locator("a")).toHaveCount(3);
  await validLinks();
});
