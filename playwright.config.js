import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  workers: 1,
  reporter: "list",
  // Served one folder up, so that the page runs from a sub-path as it does on GitHub Pages.
  use: { ...devices["Desktop Chrome"], baseURL: "http://127.0.0.1:4178/site/" },
  webServer: {
    command: "node e2e/serve.js",
    url: "http://127.0.0.1:4178/site/",
    reuseExistingServer: false,
  },
});
