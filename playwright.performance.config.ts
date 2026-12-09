import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "./performance",
  workers: 1,
  outputDir: "performance-results",
});
