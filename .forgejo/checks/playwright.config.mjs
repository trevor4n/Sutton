import { defineConfig, devices } from '@playwright/test'

// The browser check: plays the game in the browsers visitors use. In this folder:
//   npm ci --ignore-scripts && npm run browsers     checks the files in this repo
//   LIVE=1 npm run browsers                         checks the live site
//
// On Forgejo it uses the real Chrome and Edge. On your own machine Playwright's Chromium stands in
// for both, as installing those needs sudo. WebKit is the engine inside Safari and iPhone browsers:
// close to the real thing, but it can't show faults that only happen on an iPhone.
const live = !!process.env.LIVE
const ci = !!process.env.CI
const LOCAL = 'http://127.0.0.1:4183'
const real = (channel) => (ci ? { channel } : {})

export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.mjs',
  outputDir: 'node_modules/.cache/playwright',
  fullyParallel: true,
  forbidOnly: ci,
  retries: ci ? 1 : 0,
  workers: ci ? 3 : 4,
  timeout: 90_000, // a whole game takes about 30 seconds without a graphics card
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: { baseURL: live ? 'https://trevor4n-sutton.netlify.app' : LOCAL },
  webServer: live ? undefined : { command: 'node serve.mjs 4183', url: LOCAL },
  projects: [
    { name: 'chrome', use: { ...devices['Desktop Chrome'], ...real('chrome') } },
    { name: 'edge', use: { ...devices['Desktop Edge'], channel: undefined, ...real('msedge') } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'safari', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
    { name: 'iphone-sideways', use: { ...devices['iPhone 15 landscape'] } },
    { name: 'android', use: { ...devices['Pixel 7'], ...real('chrome') } },
  ],
})
