import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Request } from "../src/worker/protocol";

declare global {
  interface Window {
    recoveryProbe: {
      instances: Worker[];
      hold: boolean;
      failConstruction: boolean;
      failPost: boolean;
      obsolete: (() => void) | null;
    };
  }
}

async function importSample(page: Page) {
  await page.getByRole("button", { name: "Try inventory sample" }).click();
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page
    .getByRole("button", { name: "Import source preview", exact: true })
    .click();
}

async function restart(page: Page) {
  const panel = page.locator('[aria-labelledby="worker-recovery-heading"]');
  const button = panel.getByRole("button", {
    name: "Restart processing",
    exact: true,
  });
  await expect(button).toBeDisabled();
  await panel
    .getByRole("checkbox", { name: "I understand restarting" })
    .check();
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#import-heading")).toBeFocused();
  await expect(page.getByRole("status")).toContainText(
    "Local processing restarted",
  );
  await expect(page.locator("#source-heading")).toHaveCount(0);
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
  );
  await expect
    .poll(() =>
      page.evaluate(() => !!window.recoveryProbe.instances.at(-1)?.onmessage),
    )
    .toBe(true);
}

test.beforeEach(async ({ page }) => {
  // Fault injection wraps the real module worker; there is no production test hook.
  await page.addInitScript(() => {
    const probe: Window["recoveryProbe"] = {
      instances: [],
      hold: false,
      failConstruction: false,
      failPost: false,
      obsolete: null,
    };
    window.recoveryProbe = probe;
    window.Worker = new Proxy(window.Worker, {
      construct(target, args) {
        if (probe.failConstruction) throw new Error("private-startup-sentinel");
        const instance = Reflect.construct(target, args) as Worker;
        const post = instance.postMessage.bind(instance);
        instance.postMessage = (message: unknown) => {
          if (probe.failPost)
            throw new DOMException("private-post-sentinel", "DataCloneError");
          if (probe.hold) {
            const request = message as Request;
            const callback = instance.onmessage;
            probe.obsolete = () =>
              callback?.call(
                instance,
                new MessageEvent("message", {
                  data: {
                    ...request,
                    type: "imported",
                    headers: ["obsolete-secret"],
                    total: 1,
                    rows: [
                      {
                        rowId: "row:1",
                        sourceLine: 2,
                        cells: ["obsolete-secret"],
                      },
                    ],
                  },
                }),
              );
            return;
          }
          post(message);
        };
        probe.instances.push(instance);
        return instance;
      },
    });
  });
});

test("confirmed stuck-worker restart ignores old callbacks and permits a fresh import without storage", async ({
  page,
  browserName,
}) => {
  const payloads: string[] = [];
  page.on("request", (r) => {
    if (r.postData() || !["GET", "HEAD"].includes(r.method()))
      payloads.push(r.url());
  });
  await page.goto("/");
  await importSample(page);
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  const previousWorkers = await page.evaluate(
    () => window.recoveryProbe.instances.length,
  );
  await page.context().setOffline(true);
  await page.evaluate(() => {
    window.recoveryProbe.hold = true;
  });
  await page.getByRole("checkbox", { name: "I confirm the delimiter" }).check();
  await page
    .getByRole("checkbox", { name: "I understand importing replaces" })
    .check();
  await page
    .getByRole("button", { name: "Import source preview", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Cancel processing", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Cancel processing", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Try inventory sample" }),
  ).toBeDisabled();
  const recovery = page.locator('[aria-labelledby="worker-recovery-heading"]');
  await expect(recovery).toContainText("try Cancel processing first");
  await recovery.screenshot({
    path: `/tmp/importdesk-recovery-${browserName}-desktop.png`,
  });
  await page.setViewportSize({ width: 360, height: 800 });
  await recovery.screenshot({
    path: `/tmp/importdesk-recovery-${browserName}-mobile.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.context().setOffline(false);
  await restart(page);
  await page.evaluate(() => {
    window.recoveryProbe.hold = false;
  });
  await importSample(page);
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.context().setOffline(true);
  await page.evaluate(() => window.recoveryProbe.obsolete?.());
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await expect(page.locator("body")).not.toContainText("obsolete-secret");
  await expect(
    page.getByRole("table").first().getByText("000123", { exact: true }),
  ).toHaveCount(2);
  expect(
    await page.evaluate(
      (previousWorkers) => ({
        local: localStorage.length,
        replaced: window.recoveryProbe.instances.length > previousWorkers,
        handlersDetached: window.recoveryProbe.instances
          .slice(0, -1)
          .every(
            (w) =>
              w.onmessage === null &&
              w.onerror === null &&
              w.onmessageerror == null,
          ),
      }),
      previousWorkers,
    ),
  ).toEqual({ local: 0, replaced: true, handlersDetached: true });
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await page.context().setOffline(false);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
  expect(payloads).toEqual([]);
});

test("fatal worker errors invalidate live controls and recover the exact saved cursor without a page reload", async ({
  page,
  browserName,
}) => {
  await page.goto("/");
  await importSample(page);
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.getByRole("checkbox", { name: "I confirm all inventory" }).check();
  await page
    .getByRole("button", { name: "Check inventory values", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("4 rows need attention");
  await page.locator("#repair-value").fill("Saved stool");
  await page
    .getByRole("button", { name: "Preview replacement", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Apply 1 replacements", exact: true })
    .click();
  await page.getByRole("checkbox", { name: "I understand restarting" }).check();
  await page
    .getByRole("button", { name: "Undo last step", exact: true })
    .click();
  await expect(
    page.getByRole("checkbox", { name: "I understand restarting" }),
  ).not.toBeChecked();
  const saved = page.locator('[aria-labelledby="saved-session-heading"]');
  await saved.getByRole("checkbox", { name: "I allow saving" }).check();
  await saved
    .getByRole("button", { name: "Prepare session save", exact: true })
    .click();
  await saved
    .getByRole("button", { name: "Save prepared session", exact: true })
    .click();
  await expect(saved).toContainText("Save completed");
  const snapshotBefore = await page.evaluate(async () => {
    const storagePath = "/src/storage/sessions.ts";
    const { loadSession }: typeof import("../src/storage/sessions") =
      await import(/* @vite-ignore */ storagePath);
    const result = await loadSession();
    if (result.state !== "ready") throw new Error("Missing fixture save");
    return {
      original: await result.snapshot.original.text(),
      recipe: result.snapshot.recipe,
      cursor: result.snapshot.cursor,
    };
  });
  await page.context().setOffline(true);
  await page
    .workers()
    .at(-1)!
    .evaluate(() => {
      setTimeout(() => {
        throw new Error("private-worker-sentinel");
      }, 0);
    });
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByRole("alert")).toContainText(
    "Local processing is unavailable",
  );
  await expect(page.locator("#source-heading")).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: "Download original backup", exact: true }),
  ).toHaveCount(0);
  await expect(
    saved.getByRole("button", { name: "Inspect saved session", exact: true }),
  ).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Try inventory sample" }),
  ).toBeDisabled();
  await page
    .getByRole("button", { name: "Prepare diagnostic report", exact: true })
    .click();
  await expect(
    page.locator('[aria-labelledby="diagnostics-heading"] pre'),
  ).toContainText('"errorCode": "WORKER"');
  await expect(page.locator("body")).not.toContainText(
    "private-worker-sentinel",
  );
  await page
    .locator('[aria-labelledby="worker-recovery-heading"]')
    .screenshot({ path: `/tmp/importdesk-worker-failed-${browserName}.png` });
  await page.context().setOffline(false);
  await restart(page);
  await expect
    .poll(() =>
      page
        .workers()
        .at(-1)
        ?.evaluate(() => typeof self.onmessage),
    )
    .toBe("function");
  await page.context().setOffline(true);
  await saved
    .getByRole("button", { name: "Inspect saved session", exact: true })
    .click();
  await expect(saved).toContainText("0 active steps · 1 redo steps");
  await saved.getByRole("checkbox", { name: "I confirm replacing" }).check();
  await saved
    .getByRole("button", { name: "Reopen saved session", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "Saved session reopened: 5 rows; 0 active steps; 1 redo steps",
  );
  await page
    .getByRole("button", { name: "Redo next step", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "1 active steps; 3 rejected rows",
  );
  await page.context().setOffline(false);
  const snapshotAfter = await page.evaluate(async () => {
    const storagePath = "/src/storage/sessions.ts";
    const { loadSession }: typeof import("../src/storage/sessions") =
      await import(/* @vite-ignore */ storagePath);
    const result = await loadSession();
    if (result.state !== "ready") throw new Error("Missing fixture save");
    return {
      original: await result.snapshot.original.text(),
      recipe: result.snapshot.recipe,
      cursor: result.snapshot.cursor,
    };
  });
  expect(snapshotAfter).toEqual(snapshotBefore);
  await expect(
    page.getByRole("table").first().getByText("000123", { exact: true }),
  ).toHaveCount(2);
});

test("startup, message deserialization and post failures each offer a retry with fresh consent", async ({
  page,
}) => {
  await page.addInitScript(() => {
    window.recoveryProbe.failConstruction = true;
  });
  await page.goto("/");
  await expect(page.getByRole("alert")).toContainText(
    "Local processing is unavailable",
  );
  await page.evaluate(() => {
    window.recoveryProbe.failConstruction = false;
  });
  await restart(page);
  await page.evaluate(() =>
    window.recoveryProbe.instances
      .at(-1)!
      .dispatchEvent(new MessageEvent("messageerror")),
  );
  await expect(page.getByRole("alert")).toContainText(
    "Local processing is unavailable",
  );
  await restart(page);
  await page.evaluate(() => {
    window.recoveryProbe.failPost = true;
  });
  await importSample(page);
  await expect(page.getByRole("alert")).toContainText(
    "Local processing is unavailable",
  );
  await page.evaluate(() => {
    window.recoveryProbe.failPost = false;
  });
  await restart(page);
  await importSample(page);
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
});

test("unavailable offline worker assets keep restart recoverable without creating browser storage", async ({
  page,
}) => {
  await page.goto("/");
  await importSample(page);
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
  await page.route("**/src/worker/import.worker.ts*", (route) =>
    route.abort("internetdisconnected"),
  );
  await page.context().setOffline(true);
  await page.getByRole("checkbox", { name: "I understand restarting" }).check();
  await page
    .getByRole("button", { name: "Restart processing", exact: true })
    .click();
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByRole("alert")).toContainText(
    "Local processing is unavailable",
  );
  await expect(
    page.locator('[aria-labelledby="worker-recovery-heading"]'),
  ).toContainText("reconnect and retry");
  await expect(
    page.getByRole("checkbox", { name: "I understand restarting" }),
  ).not.toBeChecked();
  await expect(
    page.getByRole("button", { name: "Restart processing", exact: true }),
  ).toBeDisabled();
  expect(await page.evaluate(() => indexedDB.databases())).toEqual([]);
  await page.unroute("**/src/worker/import.worker.ts*");
  await page.context().setOffline(false);
  await restart(page);
  await importSample(page);
  await expect(page.getByRole("status")).toContainText("5 source rows ready");
});
