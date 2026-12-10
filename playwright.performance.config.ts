import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "./performance",
  workers: 1,
  reporter: [
    ["list"],
    ["json", { outputFile: "performance-results/report.json" }],
  ],
  outputDir: "performance-results",
});
