import { expect, test } from "@playwright/test";

test("a custom preview publishes its focus before accepting another edit", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const observations: boolean[] = [];
    Object.assign(window, { previewPublicationFocus: observations });
    const seen = new WeakSet<Element>();
    new MutationObserver(() => {
      const heading = document.getElementById("custom-step-preview-heading");
      if (heading && !seen.has(heading)) {
        seen.add(heading);
        observations.push(document.activeElement === heading);
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto("/");
  await page
    .getByLabel("Choose CSV", { exact: true })
    .setInputFiles("fixtures/parts.csv");
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page.getByRole("button", { name: "Import source preview" }).click();
  await page
    .getByLabel("Choose custom destination recipe JSON")
    .setInputFiles("fixtures/parts-recipe.json");
  await page
    .getByRole("checkbox", {
      name: "I confirm replacing the active destination",
    })
    .check();
  await page
    .getByRole("button", { name: "Preview custom recipe replacement" })
    .click();
  await page
    .getByRole("button", { name: "Replace with 1 recipe steps" })
    .click();
  await page
    .getByRole("combobox", { name: "Custom destination field" })
    .selectOption("serial");
  await page
    .getByRole("button", { name: "Preview custom repair", exact: true })
    .click();
  await expect(page.locator("#custom-step-preview-heading")).toBeFocused();
  expect(
    await page.evaluate(() => Reflect.get(window, "previewPublicationFocus")),
  ).toEqual([true]);
});
