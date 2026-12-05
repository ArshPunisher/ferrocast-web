import { defineConfig, devices } from '@playwright/test'

// Tests run against the built site (`astro build` first), served by `astro preview`.
const port = Number(process.env.SITE_TEST_PORT ?? 5301)
const intlPort = port + 1

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  use: { baseURL: `http://localhost:${port}` },
  webServer: [
    {
      // --ignore-lock: astro allows one preview at a time, and a dev preview may already run.
      command: `pnpm exec astro preview --ignore-lock --port ${port}`,
      url: `http://localhost:${port}/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // The site is tested in two states: the one that ships today (selling outside India off,
      // built into dist by `pnpm build`) and the one that ships when Paddle is live
      // (PUBLIC_FC_INTERNATIONAL=1). This builds the second one into dist-intl and serves it.
      command: `FC_OUT_DIR=dist-intl PUBLIC_FC_INTERNATIONAL=1 pnpm exec astro build && FC_OUT_DIR=dist-intl pnpm exec astro preview --ignore-lock --port ${intlPort}`,
      timeout: 180_000,
      url: `http://localhost:${intlPort}/`,
      reuseExistingServer: false,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      testIgnore: /mobile\.spec\.ts|\.intl\.spec\.ts/,
    },
    {
      // The site with selling outside India on (the state after Paddle goes live).
      name: 'chromium-intl',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://localhost:${intlPort}`,
      },
      testMatch: /\.intl\.spec\.ts/,
    },
    {
      name: 'webkit-mobile',
      use: { ...devices['iPhone 13'], viewport: { width: 375, height: 812 } },
      testMatch: /mobile\.spec\.ts/,
    },
  ],
})
