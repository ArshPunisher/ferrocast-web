import { defineConfig, devices } from '@playwright/test'

// Tests run against the built site (`astro build` first), served by `astro preview`.
const port = Number(process.env.SITE_TEST_PORT ?? 5301)
const intlPort = port + 1
const indiaPort = port + 2

export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  // A fixed time zone: the pricing page's first region depends on it (India starts on rupees).
  use: { baseURL: `http://localhost:${port}`, timezoneId: 'UTC' },
  webServer: [
    {
      // --ignore-lock: astro allows one preview at a time, and a dev preview may already run.
      command: `pnpm exec astro preview --ignore-lock --port ${port}`,
      url: `http://localhost:${port}/`,
      reuseExistingServer: !process.env.CI,
    },
    {
      // The site is tested in three states. dist is the one that ships (`pnpm build`, no
      // environment): selling outside India on, international checkout not open yet. dist-intl is
      // the state after Paddle goes live (PUBLIC_FC_INTL_CHECKOUT=1). dist-india is the India-only
      // site (PUBLIC_FC_INTERNATIONAL=0), the switch that turns selling abroad off again.
      command: `FC_OUT_DIR=dist-intl PUBLIC_FC_INTERNATIONAL=1 PUBLIC_FC_INTL_CHECKOUT=1 pnpm exec astro build && FC_OUT_DIR=dist-intl pnpm exec astro preview --ignore-lock --port ${intlPort}`,
      timeout: 180_000,
      url: `http://localhost:${intlPort}/`,
      reuseExistingServer: false,
    },
    {
      command: `FC_OUT_DIR=dist-india PUBLIC_FC_INTERNATIONAL=0 pnpm exec astro build && FC_OUT_DIR=dist-india pnpm exec astro preview --ignore-lock --port ${indiaPort}`,
      timeout: 180_000,
      url: `http://localhost:${indiaPort}/`,
      reuseExistingServer: false,
    },
  ],
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
      testIgnore: /mobile\.spec\.ts|\.intl\.spec\.ts|\.india\.spec\.ts/,
    },
    {
      // The site with international checkout open (the state after Paddle goes live).
      name: 'chromium-intl',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://localhost:${intlPort}`,
      },
      testMatch: /\.intl\.spec\.ts/,
    },
    {
      // The India-only site (selling outside India switched off).
      name: 'chromium-india',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        baseURL: `http://localhost:${indiaPort}`,
      },
      testMatch: /\.india\.spec\.ts/,
    },
    {
      name: 'webkit-mobile',
      use: { ...devices['iPhone 13'], viewport: { width: 375, height: 812 } },
      testMatch: /mobile\.spec\.ts/,
    },
  ],
})
