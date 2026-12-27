import { expect, test, type Page } from '@playwright/test'
import { demo, fault, open, pastSetupQuestions } from './helpers'

test.describe('home', () => {
  test('shows connections, the queue, stats and recent events', async ({ page }) => {
    await open(page)
    await expect(
      page.getByRole('heading', { name: /You’re live|Ready when you are/ }),
    ).toBeVisible()
    const strip = page.getByRole('list', { name: 'Connections' }).first()
    for (const p of ['Twitch', 'YouTube', 'Kick', 'OBS'])
      await expect(strip.getByRole('link', { name: new RegExp(`^${p}:`) })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Alert queue' })).toBeVisible()
    await expect(page.getByText('Watching now')).toBeVisible()
    await expect(page.getByText('BitBaron')).toBeVisible()
  })

  test('test alert is two clicks and plays in the queue', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Test alert' }).click()
    await page.getByRole('menuitem', { name: /Tip/ }).click()
    await expect(page.getByText(/Test tip sent/)).toBeVisible()
    await expect(page.getByText('Asha tipped ₹500!').first()).toBeVisible()
  })

  test('pause and resume alerts in one click each', async ({ page }) => {
    await open(page)
    await page.getByRole('button', { name: 'Pause alerts' }).click()
    await expect(page.getByText(/Paused\. Alerts keep arriving/)).toBeVisible()
    await page.getByRole('button', { name: 'Resume alerts' }).click()
    await expect(page.getByText(/Paused\. Alerts keep arriving/)).toBeHidden()
  })

  test('why did this not alert explains Twitch hiding a follow', async ({ page }) => {
    await open(page, 'chat')
    const row = page.getByRole('listitem').filter({ hasText: 'quietfan_2009' })
    await row.hover()
    await row.getByRole('button', { name: /Why did or didn't/ }).click()
    await expect(page.getByRole('dialog')).toContainText('Twitch hid this follow')
  })

  test('copies the overlay URL', async ({ page, context, browserName }) => {
    test.skip(browserName !== 'chromium', 'clipboard permission is Chromium-only in Playwright')
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await open(page)
    await page.getByRole('button', { name: 'Copy overlay URL' }).click()
    await expect(page.getByText(/Copied the “Main scene” overlay URL/)).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(
      /\/o\/[0-9a-f]{32}\/$/,
    )
  })
})

test.describe('chat', () => {
  test('sends a message to every platform', async ({ page }) => {
    await open(page, 'chat')
    const box = page.getByRole('textbox', { name: 'Message' })
    await box.fill('hello from the dashboard')
    await box.press('Enter')
    await expect(
      page.getByRole('log', { name: 'Merged chat' }).getByText('hello from the dashboard'),
    ).toHaveCount(3)
  })

  test('the chat and events columns do not move while the page opens', async ({ page }) => {
    // The page asked for the full width only after its first paint, so the Events column
    // opened at one width and jumped to another a moment later (and a click aimed at a
    // line missed when the rows moved under it). Every painted frame must show the same widths.
    await page.addInitScript(() => {
      const frames: string[] = []
      ;(window as unknown as { __cols: string[] }).__cols = frames
      const sample = () => {
        const events = document.querySelector('[data-testid="chat-events-pane"]')
        const chat = document.querySelector('[role="log"]')
        if (events && chat)
          frames.push(
            `${Math.round(chat.getBoundingClientRect().width)}/${Math.round(events.getBoundingClientRect().width)}`,
          )
      }
      // Read after the frame is painted (a task after the animation frame), so a width that
      // React corrects before the paint is not counted as a jump.
      const tick = () => {
        setTimeout(sample, 0)
        requestAnimationFrame(tick)
      }
      requestAnimationFrame(tick)
    })
    await open(page, 'chat')
    await expect(page.getByRole('log', { name: 'Merged chat' })).toBeVisible()
    // Give a late jump (the old one came a frame or more after the first paint) time to show.
    await page.waitForFunction(() => (window as unknown as { __cols: string[] }).__cols.length > 40)
    const seen = await page.evaluate(() => [
      ...new Set((window as unknown as { __cols: string[] }).__cols),
    ])
    expect(seen).toHaveLength(1)
  })

  test('reply goes only to the source platform', async ({ page }) => {
    await open(page, 'chat')
    const line = page
      .getByRole('log', { name: 'Merged chat' })
      .getByRole('listitem')
      .filter({ has: page.getByRole('img', { name: 'YouTube' }) })
      .last()
    // Hover the row so its toolbar shows, then the button itself: WebKit moves focus off a button
    // that was focused by script when the mouse goes down, which hid the toolbar (a focus-within
    // rule) before the mouse came up, and the click landed on the list instead.
    await line.hover()
    const reply = line.getByRole('button', { name: 'Reply on the same platform' })
    await expect(reply).toBeVisible()
    await reply.hover()
    await reply.click()
    await expect(page.getByText(/on YouTube only/)).toBeVisible()
    await page.getByRole('textbox', { name: 'Message' }).fill('thanks!')
    await page.getByRole('textbox', { name: 'Message' }).press('Enter')
    await expect(page.getByRole('log', { name: 'Merged chat' }).getByText('thanks!')).toHaveCount(1)
  })

  test('ban everywhere in three clicks', async ({ page }) => {
    await open(page, 'chat')
    const line = page
      .getByRole('log', { name: 'Merged chat' })
      .getByRole('listitem')
      .filter({ hasNot: page.getByText('Streamer') })
      .last()
    await line.hover()
    const ban = line.getByRole('button', { name: 'Ban everywhere' })
    await expect(ban).toBeVisible()
    await ban.hover()
    await ban.click()
    await page.getByRole('dialog').getByRole('button', { name: 'Ban everywhere' }).click()
    await expect(page.getByText(/is banned on Twitch, YouTube, Kick/)).toBeVisible()
  })

  test('held messages are marked for review', async ({ page }) => {
    await open(page, 'chat')
    await demo(page, '(d) => d.holdSpam("twitch")')
    await expect(page.getByText('Held for review')).toBeVisible()
  })

  test('viewer card saves a note', async ({ page }) => {
    await open(page, 'chat')
    const name = page
      .getByRole('log', { name: 'Merged chat' })
      .getByRole('listitem')
      .last()
      .getByRole('button')
      .first()
    await name.click()
    const note = page.getByRole('dialog').getByLabel(/Note/)
    await note.fill('Regular from Sunday streams')
    await note.blur()
    await expect(page.getByText('Note saved.')).toBeVisible()
  })
})

test.describe('alerts', () => {
  test.use({ viewport: { width: 1440, height: 900 } })
  const events = (page: Page) => page.getByRole('navigation', { name: 'Alert events' })

  test('editing the headline updates the preview and saves', async ({ page }) => {
    await open(page, 'alerts')
    await events(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByLabel('Headline', { exact: true }).fill('{name} joined the crew!')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
  })

  test('a broken template is explained when saving and is not saved', async ({ page }) => {
    await open(page, 'alerts')
    await events(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    await page.getByRole('tab', { name: 'Text' }).click()
    await page.getByLabel('Headline', { exact: true }).fill('{name followed')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/can’t be saved yet/)).toBeVisible()
    await expect(page.getByText(/is never closed/).first()).toBeVisible()
    await expect(page.getByText(/Saved as .* your own copy/)).toHaveCount(0)
  })

  test('add a look for big tips', async ({ page }) => {
    await open(page, 'alerts')
    await events(page).getByRole('button', { name: /^Tip/ }).first().click()
    await events(page).getByRole('button', { name: 'Add look' }).click()
    await page.getByRole('tab', { name: 'When' }).click()
    await expect(page.getByLabel('Plays when')).toBeVisible()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
  })

  test('turning an alert off is one click, from the event list', async ({ page }) => {
    await open(page, 'alerts')
    const sw = events(page).getByRole('switch', { name: 'Raid alerts' })
    await expect(sw).toBeChecked()
    await sw.click()
    await expect(sw).not.toBeChecked()
  })

  test('upload errors state the limit (413) and allowed types (415)', async ({ page }) => {
    await open(page, 'alerts')
    await events(page)
      .getByRole('button', { name: /^Follow/ })
      .first()
      .click()
    await page.getByRole('tab', { name: 'Sound' }).click()
    // If either client-rejected file reaches POST /api/v1/media, the 500 fault replaces its message.
    await fault(page, {
      path: '/api/v1/media',
      method: 'POST',
      status: 500,
      message: 'Unexpected server upload attempt.',
      times: 5,
    })
    const input = page.locator('input[type=file]').first()
    await input.setInputFiles({
      name: 'long.mp3',
      mimeType: 'audio/mpeg',
      buffer: Buffer.alloc(5 * 1024 * 1024 + 10),
    })
    await expect(page.getByText('Sounds can be up to 5 MB.')).toHaveCount(1)
    await expect(page.getByText('Sounds can be up to 5 MB.')).toBeVisible()
    await input.setInputFiles({
      name: 'tool.exe',
      mimeType: 'application/x-msdownload',
      buffer: Buffer.from('MZ'),
    })
    await expect(page.getByText('Choose an MP3, OGG or WAV file instead.')).toHaveCount(1)
    await expect(page.getByText('Choose an MP3, OGG or WAV file instead.')).toBeVisible()

    // An unidentifiable file reaches the engine and surfaces its 415 message once.
    await page.evaluate(() => window.__ferrocastDemo?.clearFaults())
    await input.setInputFiles({
      name: 'mystery.bin',
      mimeType: '',
      buffer: Buffer.from('MZ'),
    })
    await expect(page.getByText('That file type isn’t supported.')).toHaveCount(1)
    await expect(page.getByText('That file type isn’t supported.')).toBeVisible()
  })
})

test.describe('overlays', () => {
  test('add to OBS is one click', async ({ page }) => {
    await open(page, 'overlays')
    await page.getByRole('button', { name: 'Add to OBS' }).first().click()
    await expect(page.getByText('Added to OBS.')).toBeVisible()
  })

  test('when OBS is not connected it falls back to the 3-step guide', async ({ page }) => {
    await open(page, 'overlays')
    await demo(
      page,
      `(d) => d.addFault({ path: /add-to-obs/, status: 422, message: 'OBS isn’t connected.' })`,
    )
    await page.getByRole('button', { name: 'Add to OBS' }).first().click()
    await expect(page.getByRole('dialog', { name: 'Add it to OBS by hand' })).toBeVisible()
    await expect(page.getByRole('dialog')).toContainText('Browser')
  })

  test('URLs are blurred until shown, and can be regenerated', async ({ page }) => {
    await open(page, 'overlays')
    await expect(page.getByText('Overlay URL hidden').first()).toBeAttached()
    await page.getByRole('button', { name: 'More for Main scene' }).click()
    await page.getByRole('menuitem', { name: /New URL/ }).click()
    await page.getByRole('button', { name: 'Make new URL' }).click()
    await expect(
      page.getByText('New URL ready. Paste it into the overlay’s Browser source.'),
    ).toBeVisible()
  })

  test('create an overlay, then name conflicts are explained (409)', async ({ page }) => {
    await open(page, 'overlays')
    await page.getByRole('button', { name: 'New overlay' }).click()
    await page.getByLabel('Name', { exact: true }).fill('Main scene')
    await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
    await expect(page.getByText(/already have an overlay called/)).toBeVisible()
    await page.getByLabel('Name', { exact: true }).fill('Starting soon')
    await page.getByRole('dialog').getByRole('button', { name: 'Create' }).click()
    await expect(page.getByRole('heading', { name: 'Starting soon' })).toBeVisible()
  })

  test('layout editor: keyboard moves a widget and saving works', async ({ page }) => {
    await open(page, 'overlays/ov-brb')
    const w = page.getByRole('button', { name: /Alerts widget at/ })
    await w.focus()
    await w.press('ArrowRight')
    await w.press('Shift+ArrowDown')
    await expect(w).toHaveAccessibleName(/at 561, 90/)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Overlay saved. Your stream updates by itself.')).toBeVisible()
  })

  test('layout editor: the live view renders the real overlay', async ({ page }) => {
    await open(page, 'overlays/ov-main')
    await expect
      .poll(() =>
        page.evaluate(() => {
          const host = [...document.querySelectorAll('div')].find((d) =>
            d.shadowRoot?.querySelector('.fc-ov'),
          )
          const r = host?.getBoundingClientRect()
          return r ? Math.round(r.height) : 0
        }),
      )
      .toBeGreaterThan(100)
  })

  test('layout editor: drag a widget', async ({ page }) => {
    await open(page, 'overlays/ov-brb')
    const w = page.getByRole('button', { name: /Alerts widget at/ })
    const box = await w.boundingBox()
    if (!box) throw new Error('no box')
    await page.mouse.move(box.x + 30, box.y + 30)
    await page.mouse.down()
    await page.mouse.move(box.x + 130, box.y + 80, { steps: 5 })
    await page.mouse.up()
    await expect(page.getByTestId('overlay-status-bar')).toContainText('Unsaved')
  })
})

test.describe('moderation and bot', () => {
  test('panic mode: one click on, one click off, and the hotkey', async ({ page }) => {
    await open(page, 'moderation')
    await page.getByRole('button', { name: 'Start panic mode' }).click()
    await expect(page.getByText('Panic mode is on.').first()).toBeVisible()
    await expect(page.getByRole('button', { name: /Panic on/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.keyboard.press('Control+Alt+Shift+KeyP')
    await expect(page.getByRole('button', { name: /^Panic/ }).first()).toHaveAttribute(
      'aria-pressed',
      'false',
    )
  })

  test('panic on, off, on: one toast with the latest state and no banners', async ({ page }) => {
    await open(page, 'moderation')
    const panic = page.getByRole('button', { name: /^(Start panic mode|Panic)/ }).first()
    for (const pressed of ['true', 'false', 'true']) {
      await panic.click()
      await expect(panic).toHaveAttribute('aria-pressed', pressed)
    }
    const toasts = page.getByRole('region', { name: 'Notifications' })
    await expect(toasts.getByText(/Panic mode is on/)).toHaveCount(1)
    await expect(toasts.getByText(/Panic mode is off/)).toHaveCount(0)
    // Nothing about panic anywhere else on the page: no stacked top banners.
    await expect(page.getByText(/Panic mode is (on|off)/)).toHaveCount(1)
  })

  test('engine notices show as bottom toasts with alert/status roles, in-place key updates, detail (i), and recovery auto-close', async ({
    page,
  }) => {
    await open(page, 'home')
    const toasts = page.getByRole('region', { name: 'Notifications' })

    // Warn notice updates in place by key, reveals detail under (i), and never mounts a header banner area.
    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'mic-link', level: 'warn', message: 'Your mic dropped out.', detail: 'Check USB cable seating.' } })`,
    )
    await expect(toasts.getByRole('status').getByText('Your mic dropped out.')).toBeVisible()
    await expect(page.locator('[data-banners-wrap="true"]')).toHaveCount(0)

    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'mic-link', level: 'warn', message: 'Your mic dropped out. Checking connection.', detail: 'Check USB cable seating.' } })`,
    )
    // Wait for the update itself (not only for one toast): opening the detail before the update
    // lands let the re-render close it again, which made this test fail under load.
    await expect(toasts.getByText('Your mic dropped out. Checking connection.')).toBeVisible()
    await expect(toasts.getByText(/Your mic dropped out/)).toHaveCount(1)

    await toasts.getByRole('button', { name: /More about this message/ }).click()
    await expect(page.getByText('Check USB cable seating.')).toBeVisible()

    // Error notice announces assertively with role="alert" and stays open until closed.
    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'encoder', level: 'error', message: 'Encoder stopped unexpectedly.' } })`,
    )
    await expect(toasts.getByRole('alert').getByText('Encoder stopped unexpectedly.')).toBeVisible()

    await toasts
      .locator('[role="alert"]')
      .getByRole('button', { name: 'Close notification' })
      .click()
    await expect(toasts.getByText('Encoder stopped unexpectedly.')).toHaveCount(0)

    // Recovery notice on the same key replaces the persistent warning and auto-closes.
    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'mic-link', level: 'info', message: 'Your mic is back.' } })`,
    )
    await expect(toasts.getByRole('status').getByText('Your mic is back.')).toBeVisible()
    await expect(toasts.getByText('Your mic is back.')).toBeHidden()
  })

  test('Studio desk bottom-right toasts sit newest-on-top above status bar and chat composer, and full-width bottom on 375 px phone', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.addInitScript(() => {
      localStorage.setItem('fc-golive-picture', 'ferrocast')
      localStorage.removeItem('fc-studio-standby-scene')
    })
    await open(page, 'studio', 'autoplay=0&latency=0&studioEngine=1')
    await page.getByRole('button', { name: 'Start the Studio' }).click()
    await page.locator('[data-canvas-box]').waitFor({ state: 'visible', timeout: 10_000 })

    // Chat starts hidden on a fresh Studio layout; open it from Layout (lands bottom-right).
    await page.getByRole('button', { name: 'Layout' }).click()
    const layoutMenu = page.getByRole('menu', { name: 'Layout' })
    await expect(layoutMenu).toBeVisible()
    await layoutMenu.getByRole('menuitemcheckbox', { name: 'Chat' }).click()
    await page.keyboard.press('Escape')
    await expect(layoutMenu).toHaveCount(0)

    const composer = page.getByPlaceholder('Send a message to chat…')
    await expect(composer).toBeVisible()

    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'order-1', level: 'warn', message: 'Older notice first.' } })`,
    )
    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'order-2', level: 'warn', message: 'Newer notice on top.' } })`,
    )

    const toasts = page.getByRole('region', { name: 'Notifications' })
    const items = toasts.locator('[role="status"], [role="alert"]')
    await expect(items).toHaveCount(2)
    await expect(items.nth(0)).toContainText('Newer notice on top.')
    await expect(items.nth(1)).toContainText('Older notice first.')

    const statusBar = page.locator('footer[aria-label="Studio status"]')
    await expect
      .poll(async () => {
        const topBox = await items.nth(0).boundingBox()
        const botBox = await items.nth(1).boundingBox()
        const compBox = await composer.boundingBox()
        const sbBox = (await statusBar.isVisible()) ? await statusBar.boundingBox() : null
        if (!topBox || !botBox || !compBox) return false
        const newestAbove = topBox.y + topBox.height <= botBox.y + 1
        const insetRight = botBox.x > 640 && botBox.x + botBox.width <= 1280 - 8
        const clearsComposer =
          botBox.y + botBox.height <= compBox.y ||
          botBox.x + botBox.width <= compBox.x ||
          botBox.x >= compBox.x + compBox.width
        const aboveStatus = !sbBox || botBox.y + botBox.height <= sbBox.y + 1
        return newestAbove && insetRight && clearsComposer && aboveStatus
      })
      .toBe(true)

    // Chat composer stays uncovered and usable while stacked toasts are open.
    await composer.click()
    await composer.fill('Checking clear composer')
    await expect(composer).toHaveValue('Checking clear composer')

    // 375 px phone: full-width bottom stack above bottom navigation and chat composer.
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'chat')
    await expect(page.getByPlaceholder('Send a message to chat…')).toBeVisible()
    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'phone-pos', level: 'warn', message: 'Phone bottom check.' } })`,
    )
    const phoneToast = page
      .getByRole('region', { name: 'Notifications' })
      .locator('[role="status"], [role="alert"]')
      .filter({ hasText: 'Phone bottom check.' })
    await expect(phoneToast).toBeVisible()
    const tabBar = page.locator('nav[data-tab-bar]')
    const phoneComposer = page.getByPlaceholder('Send a message to chat…')
    await expect
      .poll(async () => {
        const tb = await phoneToast.boundingBox()
        const nb = await tabBar.boundingBox()
        const cb = await phoneComposer.boundingBox()
        if (!tb || !nb || !cb) return false
        return (
          tb.x >= 8 &&
          tb.x + tb.width <= 375 - 8 &&
          tb.width >= 375 - 32 &&
          tb.y > 300 &&
          tb.y + tb.height <= nb.y + 1 &&
          tb.y + tb.height <= cb.y + 1
        )
      })
      .toBe(true)

    // Reduced motion renders toasts immediately at full opacity with no transform motion.
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await open(page, 'home')
    await demo(
      page,
      `(d) => d.broadcastLive({ v: 1, type: 'notice', data: { key: 'rm-toast', level: 'info', message: 'Reduced motion instant.' } })`,
    )
    const rmCard = page
      .getByRole('region', { name: 'Notifications' })
      .locator('[role="status"], [role="alert"]')
      .filter({ hasText: 'Reduced motion instant.' })
    await expect(rmCard).toBeVisible()
    await expect
      .poll(() =>
        rmCard.evaluate((el) => {
          const cs = getComputedStyle(el)
          return cs.opacity === '1' && cs.transform === 'none'
        }),
      )
      .toBe(true)
  })

  test('the OBS chip says Connected in words, like the platforms', async ({ page }) => {
    await open(page, 'home')
    const chip = page.locator('header a[href$="settings/obs"]').first()
    await expect(chip).toContainText('Connected')
  })

  test('unban from the shared list', async ({ page }) => {
    await open(page, 'moderation')
    const row = page.getByRole('listitem').filter({ hasText: 'raid_bot_4421' })
    await row.getByRole('button', { name: /Unban/ }).click()
    // Unban asks first; the ban stays until it is confirmed.
    const confirm = page.getByRole('dialog', { name: /Unban raid_bot_4421/ })
    await expect(confirm).toBeVisible()
    await expect(row).toBeVisible()
    await confirm.getByRole('button', { name: 'Unban' }).click()
    await expect(page.getByText(/raid_bot_4421 is unbanned/)).toBeVisible()
    await expect(row).toBeHidden()
  })

  test('a bad command name is explained under the field (400)', async ({ page }) => {
    await open(page, 'bot')
    await page.getByRole('button', { name: 'New command' }).click()
    await page.getByLabel('Command', { exact: true }).fill('discord')
    await page.getByLabel('Reply', { exact: true }).fill('join us')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(/^Commands start with !/)).toBeVisible()
    await page.getByLabel('Command', { exact: true }).fill('!discord2')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText('!discord2')).toBeVisible()
  })

  test('a duplicate command is a friendly conflict (409)', async ({ page }) => {
    await open(page, 'bot')
    await page.getByRole('button', { name: 'New command' }).click()
    await page.getByLabel('Command', { exact: true }).fill('!specs')
    await page.getByLabel('Reply', { exact: true }).fill('dup')
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
    await expect(page.getByText(/!specs already exists/)).toBeVisible()
  })
})

test.describe('tips and settings', () => {
  test('tip page promises the legal name stays private', async ({ page }) => {
    await open(page, 'tips')
    // The promise sits with the ways to pay; the name field is in Profile.
    await page.getByRole('button', { name: 'Edit ways to pay' }).click()
    await expect(page.getByText(/legal name stays off the page/)).toBeVisible()
    await page.getByRole('button', { name: 'Edit profile' }).click()
    await page.getByLabel('Name viewers see').fill('')
    await page.getByRole('button', { name: 'Save changes' }).first().click()
    await expect(page.getByText('The display name must be 1 to 40 characters.')).toBeVisible()
  })

  test('export downloads a ferropack', async ({ page }) => {
    await open(page, 'settings/data')
    const dl = page.waitForEvent('download')
    await page.getByRole('button', { name: 'Export', exact: true }).click()
    expect((await dl).suggestedFilename()).toMatch(/\.ferropack$/)
  })

  test('importing a Ferrocast file shows a report of what came over', async ({ page }) => {
    await open(page, 'settings/data')
    await page.locator('input[type=file]').setInputFiles({
      name: 'old-pc.ferropack',
      mimeType: 'application/zip',
      buffer: Buffer.from('PK'),
    })
    await expect(page.getByRole('dialog', { name: 'Import finished' })).toContainText('commands')
  })

  test('OBS wrong password is a clear 422', async ({ page }) => {
    await open(page, 'settings/obs')
    await page.getByLabel('Password', { exact: true }).fill('wrong')
    await page.getByRole('button', { name: 'Connect OBS' }).click()
    await expect(page.getByText(/OBS rejected that password/)).toBeVisible()
  })

  test('never update while live', async ({ page }) => {
    await open(page, 'settings/updates')
    await expect(page.locator('#s-updates')).toContainText(
      'You’re live, so it waits until your stream ends.',
    )
    await page.getByRole('button', { name: 'See what’s new' }).click()
    await expect(
      page.getByRole('dialog').getByRole('button', { name: 'Update now' }),
    ).toBeDisabled()
  })

  test('the main currency is saved and the TTS minimum uses it', async ({ page }) => {
    await open(page, 'settings/obs')
    await page.getByLabel('Main currency').selectOption('USD')
    await expect(page.getByLabel('Main currency')).toHaveValue('USD')
    // The TTS minimum's hint follows, without a reload.
    await page.getByRole('link', { name: 'Voices and TTS' }).click()
    // The amounts show once reading aloud is on (Settings layout A, 10 Nov).
    await page.getByRole('switch', { name: 'Read messages aloud' }).click()
    await expect(page.getByText('In USD (set in Going live).')).toBeVisible()
    await page.getByRole('link', { name: 'Going live' }).click()
    await expect(page.getByLabel('Main currency')).toHaveValue('USD')
  })
})

test.describe('first run', () => {
  test('connect, then finish: setup ends at Connect', async ({ page }) => {
    // Waits on the simulated sign-in (a few seconds), so give slow CI runners room.
    test.slow()
    await open(page, 'home', 'firstrun&autoplay=0&latency=0')
    await pastSetupQuestions(page)
    await expect(page.getByRole('heading', { name: 'Connect where you stream' })).toBeVisible()
    await page
      .getByRole('listitem')
      .filter({ hasText: 'Twitch' })
      .getByRole('button', { name: 'Connect', exact: true })
      .click()
    await expect(page.getByText('FRRO-4821')).toBeVisible()
    await expect(page.getByRole('dialog')).toContainText('Connected', { timeout: 10_000 })
    // The dialog closes itself a moment after the account connects.
    await expect(page.getByRole('dialog', { name: /Twitch/ })).toBeHidden({ timeout: 5_000 })
    // Five steps: Import, Camera & mic, Use, Picture, Connect.
    await expect(
      page.getByRole('list', { name: 'Setup progress' }).getByRole('listitem'),
    ).toHaveCount(5)
    await page.getByRole('button', { name: 'Finish' }).click()
    await expect(
      page.getByRole('heading', { name: /You’re live|Ready when you are/ }),
    ).toBeVisible()
  })
})
