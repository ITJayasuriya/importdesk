import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

export default defineConfig({
  ...base,
  testDir: "./production",
  workers: 1,
  use: { baseURL: "http://127.0.0.1:43171" },
  webServer: {
    command: "npm run preview -- --port 43171 --strictPort",
    url: "http://127.0.0.1:43171",
    reuseExistingServer: false,
  },
});
