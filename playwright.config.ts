import { defineConfig } from "@playwright/test";

// Never allow the suite to inherit a production database.
const postgres = process.env.BRIEFREADY_TEST_POSTGRES_URL || "";
if (postgres && new URL(postgres).hostname !== "127.0.0.1")
  throw new Error("Tests require a loopback PostgreSQL server");
export default defineConfig({
  workers: 1,
  testDir: "./tests/e2e",
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:3478",
    actionTimeout: 12000,
    headless: true,
    channel: process.env.PLAYWRIGHT_CHANNEL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: {
    command: "npx next start -p 3478 -H 127.0.0.1",
    url: "http://127.0.0.1:3478/api/health",
    reuseExistingServer: false,
    env: {
      BRIEFREADY_POSTGRES_URL: "",
      NETLIFY_DB_URL: postgres,
      BRIEFREADY_DB_PATH: "data/test-" + crypto.randomUUID() + ".db",
      BRIEFREADY_SECRET: crypto.randomUUID(),
      OPENAI_API_KEY: "",
      ANTHROPIC_API_KEY: "",
      GEMINI_API_KEY: "",
    },
    timeout: 60_000,
  },
});
