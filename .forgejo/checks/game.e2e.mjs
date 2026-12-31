import { readFileSync } from 'node:fs'
import { test as base, expect } from '@playwright/test'

// Plays the game as a visitor would. analytics.js doesn't measure browsers driven by a script, and
// requests to Google are stopped here as well, so none of this reaches the visitor numbers.

const live = !!process.env.LIVE
const PICTURE = readFileSync(new URL('../../android-chrome-192x192.png', import.meta.url))
const PHOTOS = '/.netlify/functions/token-hider'

// Desktop windows get resized, so those browsers try each of these. Phones keep their own size.
const SIZES = [[320, 568], [768, 1024], [1024, 600], [1440, 900]]

// Fails a test if anything goes wrong on the page while it runs. Except on the live site, a picture
// from the repo stands in for every Unsplash photo.
const test = base.extend({
  problems: [async ({ page }, use) => {
    const problems = []
    await page.route(/googletagmanager\.com|google-analytics\.com|analytics\.google\.com/, (route) => {
      problems.push(`asked for ${new URL(route.request().url()).host}`)
      return route.abort()
    })
    if (!live) {
      await page.route('https://images.unsplash.com/**', (route) => route.fulfill({
        body: PICTURE, contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' },
      }))
    }
    page.on('pageerror', (e) => problems.push(`script error: ${e.message}`))
    page.on('console', (m) => {
      if (live && m.text().includes('images.unsplash.com')) return // one photo lost on the way. The photo test below looks at the pads
      if (m.type() === 'error') problems.push(`console error: ${m.text()}`)
    })
    page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} for ${r.url()}`) })
    await use(problems)
    expect(problems, 'errors on the page').toEqual([])
  }, { auto: true }],
})

const start = (page) => page.locator('#suttonButton')
const pads = (page) => page.locator('.grid-item')
const number = (page, id) => page.locator(`#${id} .info-number`)

const open = async (page) => {
  await page.goto('/')
  await expect(page.locator('body')).toHaveClass(/ready/)
}

const press = (locator, isMobile) => (isMobile ? locator.tap() : locator.click())

// Notes each pad Sutton lights up, until it's the player's turn
const watchPattern = (page) => page.evaluate(() => {
  const wrapper = document.querySelector('.wrapper')
  const lit = new WeakMap()
  window.pattern = []
  new MutationObserver((changes) => {
    for (const { target } of changes) {
      if (!target.classList.contains('grid-item')) continue
      const bright = target.classList.contains('bright')
      if (bright && !lit.get(target) && !wrapper.classList.contains('your-turn')) window.pattern.push(target.id)
      lit.set(target, bright)
    }
  }).observe(wrapper, { subtree: true, attributes: true, attributeFilter: ['class'] })
})
const myTurn = async (page) => {
  await expect(start(page)).toHaveText(/your\s*turn/i, { timeout: 20_000 })
  return page.evaluate(() => window.pattern.splice(0))
}

test('a whole game: right rounds, a wrong pad, game over and play again', async ({ page, isMobile }) => {
  const ROUNDS = 3
  await open(page)
  await watchPattern(page)
  await press(start(page), isMobile)

  let before = []
  for (let round = 1; round <= ROUNDS; round++) {
    const pattern = await myTurn(page)
    expect(pattern.slice(0, -1), 'the pattern grows by one').toEqual(before)
    expect(pattern).toHaveLength(round)
    for (const id of pattern) await press(page.locator(`#${id}`), isMobile)
    await expect(number(page, 'streak')).toHaveText(String(round))
    before = pattern
  }

  const [right] = await myTurn(page)
  const wrong = pads(page).and(page.locator(`:not(#${right})`)).first()
  await press(wrong, isMobile)
  await expect(wrong).toHaveText('game over!')
  await expect(number(page, 'streak')).toHaveText(String(ROUNDS))
  await expect(number(page, 'highScore')).toHaveText(String(ROUNDS))
  await expect(page.locator('#highScore')).toBeVisible()

  await expect(start(page)).not.toHaveClass(/is-waiting/) // "Play again" can be pressed
  await press(start(page), isMobile)
  expect(await myTurn(page), 'a new pattern').toHaveLength(1)
  await expect(number(page, 'streak')).toHaveText('0')
  await expect(number(page, 'highScore'), 'the high score is kept').toHaveText(String(ROUNDS))
})

test('every pad shows a photo from the photo function', async ({ page }) => {
  const answered = page.waitForResponse((r) => r.url().includes(PHOTOS))
  await open(page)
  const response = await answered
  expect(response.status()).toBe(200)
  const photos = await response.json()
  expect(photos.length).toBeGreaterThanOrEqual(16)
  expect(Object.keys(photos[0]).sort(), 'only the fields the game uses').toEqual(['links', 'urls', 'user'])

  const shown = await pads(page).evaluateAll((all) => Promise.all(all.map((pad) => new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(true)
    img.onerror = () => resolve(false)
    img.src = getComputedStyle(pad).backgroundImage.slice(5, -2)
  }))))
  expect(shown).not.toContain(false)
  expect(shown.length).toBeGreaterThanOrEqual(12)
})

test('with the photo function down, the saved photos show instead', async ({ page, problems }) => {
  await page.route(`**${PHOTOS}*`, (route) => route.fulfill({ status: 502, contentType: 'application/json', body: '{}' }))
  await open(page)
  await expect(pads(page).first()).toHaveCSS('background-image', /images\.unsplash\.com/)
  expect(problems.splice(0).filter((p) => !p.includes('502')), 'nothing else went wrong').toEqual([])
})

test('nothing sticks out sideways', async ({ page, isMobile }) => {
  await open(page)
  for (const size of isMobile ? [null] : SIZES) {
    if (size) await page.setViewportSize({ width: size[0], height: size[1] })
    // polled, as the page may take a moment to settle at a new size
    await expect.poll(() => page.evaluate(() => {
      const width = document.documentElement.clientWidth
      return [...document.querySelectorAll('.grid-item, #suttonButton, .instructions, .made-by')]
        .filter((el) => { const r = el.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > width + 1) })
        .map((el) => el.id || el.className)
        .concat(document.scrollingElement.scrollWidth > width + 1 ? ['the page'] : [])
    }), `too wide at ${size ? size.join('x') : 'phone size'}`).toEqual([])
  }
})

test('plus and minus change the number of pads', async ({ page, isMobile }) => {
  await open(page)
  const count = await pads(page).count()
  await press(page.locator('#minus'), isMobile)
  await expect.poll(() => pads(page).count()).toBeLessThan(count)
  await press(page.locator('#plus'), isMobile)
  await expect(pads(page)).toHaveCount(count)
})

test('How to play opens, and the back button closes it', async ({ page, isMobile }) => {
  await open(page)
  const help = page.getByRole('dialog')
  await expect(help).toBeHidden()
  await press(page.getByRole('button', { name: 'How to play' }), isMobile)
  await expect(help).toBeVisible()
  await page.goBack()
  await expect(help).toBeHidden()
  await expect(page).toHaveURL('/')
})

test('the monogram shows', async ({ page }) => {
  await open(page)
  if (await page.evaluate(() => matchMedia('(min-width: 801px)').matches)) await expect(page.locator('trevs-monogram')).toBeVisible()
  else await expect.poll(() => page.locator('.made-by-mark').evaluate((img) => img.naturalWidth)).toBeGreaterThan(0)
})
