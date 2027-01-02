import { expect, test } from "@playwright/test";

for (const result of [
  "validation",
  "members",
  "issues",
  "diagnostic",
  "duplicate",
  "export",
] as const) {
  test(`${result} result publishes focus before returning interactive controls`, async ({
    page,
  }) => {
    await page.addInitScript((result) => {
      const observations: boolean[] = [];
      Object.assign(window, { resultPublicationFocus: observations });
      const selector =
        result === "validation"
          ? "#required-heading"
          : result === "members"
            ? '[aria-label="Unresolved duplicate members"]'
            : result === "duplicate"
              ? "#duplicates-preview-heading"
              : result === "issues"
                ? '[aria-label="All inventory issues"]'
                : result === "diagnostic"
                  ? "#diagnostics-heading ~ h3"
                  : "#receipt-heading";
      const target =
        result === "members"
          ? "duplicates-heading"
          : result === "issues"
            ? "issues-heading"
            : selector.slice(1);
      const seen = new WeakSet<Element>();
      new MutationObserver(() => {
        const published = document.querySelector(selector);
        if (published && !seen.has(published)) {
          seen.add(published);
          observations.push(
            result === "diagnostic"
              ? document.activeElement === published
              : document.activeElement?.id === target,
          );
        }
      }).observe(document, { childList: true, subtree: true });
    }, result);
    await page.goto("/");
    await page.getByRole("button", { name: "Try inventory sample" }).click();
    await page
      .getByRole("checkbox", { name: "I confirm the delimiter" })
      .check();
    await page.getByRole("button", { name: "Import source preview" }).click();
    await page
      .getByRole("checkbox", { name: "I confirm all inventory" })
      .check();
    await page.getByRole("button", { name: "Check inventory values" }).click();
    await expect(page.getByRole("status")).toContainText(
      "4 rows need attention",
    );
    await page.context().setOffline(true);
    if (result === "validation") {
      await expect(page.locator("#required-heading")).toBeFocused();
    } else if (result === "issues") {
      await page
        .getByRole("button", { name: "Browse matching issues" })
        .click();
      await expect(page.locator("#issues-heading")).toBeFocused();
    } else if (result === "diagnostic") {
      await page
        .getByRole("button", { name: "Prepare diagnostic report" })
        .click();
      await expect(
        page.getByRole("heading", { name: "Inspect diagnostic JSON" }),
      ).toBeFocused();
    } else if (result === "export") {
      await page
        .getByRole("checkbox", { name: "Export accepted rows" })
        .check();
      await page
        .getByRole("button", { name: "Prepare export for review" })
        .click();
      await expect(page.locator("#receipt-heading")).toBeFocused();
    } else {
      await page.getByRole("button", { name: "Review duplicate rows" }).click();
      await expect(page.locator("#duplicates-heading")).toBeFocused();
      if (result === "duplicate") {
        await page
          .getByRole("button", {
            name: "Preview retaining line 2",
            exact: true,
          })
          .click();
        await expect(page.locator("#duplicates-preview-heading")).toBeFocused();
      }
    }
    expect(
      await page.evaluate(() => Reflect.get(window, "resultPublicationFocus")),
    ).toEqual([true]);
  });
}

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
