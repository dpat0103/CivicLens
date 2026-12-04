import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  use: {
    baseURL: "http://localhost:3198",
    channel: process.env.PLAYWRIGHT_CHANNEL,
  },
  webServer: [
    {
      command: `${process.env.CIVICLENS_PYTHON || "python"} -m tests.smoke_server`,
      cwd: "../backend",
      url: "http://127.0.0.1:8000/ping",
    },
    {
      command: "npm run start -- --port 3198",
      url: "http://localhost:3198",
      env: { NEXT_PUBLIC_API_URL: "http://127.0.0.1:8000" },
    },
  ],
});
