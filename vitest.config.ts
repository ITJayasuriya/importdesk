import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}", "performance/**/*.test.ts"],
    passWithNoTests: true,
  },
});
