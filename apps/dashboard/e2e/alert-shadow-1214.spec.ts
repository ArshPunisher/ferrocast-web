import { expect, test, type Page } from '@playwright/test'
import { DEFAULT_READABLE_SHADOW } from '@ferrocast/api'
import { inflateSync } from 'node:zlib'
import { demo, layoutSettled, open } from './helpers'

interface PngImage {
  w: number
  h: number
  ch: number
  px: Uint8Array
}

function decodePng(buf: Buffer): PngImage {
  let pos = 8
  let w = 0
  let h = 0
  let ch = 4
  const parts: Buffer[] = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      w = data.readUInt32BE(0)
      h = data.readUInt32BE(4)
      ch = data[9] === 2 ? 3 : 4
    } else if (type === 'IDAT') parts.push(data)
    pos += 12 + len
  }
  const raw = inflateSync(Buffer.concat(parts))
  const stride = w * ch
  const px = new Uint8Array(h * stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)]
    const row = y * stride
    const src = y * (stride + 1) + 1
    for (let x = 0; x < stride; x++) {
      const a = x >= ch ? px[row + x - ch]! : 0
      const b = y > 0 ? px[row - stride + x]! : 0
      const c = x >= ch && y > 0 ? px[row - stride + x - ch]! : 0
      const v = raw[src + x]!
      let p = 0
      if (f === 1) p = a
      else if (f === 2) p = b
      else if (f === 3) p = (a + b) >> 1
      else if (f === 4) {
        const pa = Math.abs(b - c)
        const pb = Math.abs(a - c)
        const pc = Math.abs(a + b - 2 * c)
        p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      px[row + x] = (v + p) & 255
    }
  }
  return { w, h, ch, px }
}

function countNonWhiteInTitle(
  buf: Buffer,
  stageBox: { left: number; top: number; width: number; height: number },
  titleBox: { left: number; top: number; right: number; bottom: number },
): number {
  const img = decodePng(buf)
  const sx = img.w / stageBox.width
  const sy = img.h / stageBox.height
  const x0 = Math.max(0, Math.floor((titleBox.left - stageBox.left - 8) * sx))
  const x1 = Math.min(img.w - 1, Math.ceil((titleBox.right - stageBox.left + 8) * sx))
  const y0 = Math.max(0, Math.floor((titleBox.top - stageBox.top - 8) * sy))
  const y1 = Math.min(img.h - 1, Math.ceil((titleBox.bottom - stageBox.top + 8) * sy))
  let darkOrShadow = 0
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const i = (y * img.w + x) * img.ch
      const lum = 0.2126 * img.px[i]! + 0.7152 * img.px[i + 1]! + 0.0722 * img.px[i + 2]!
      if (lum < 210) darkOrShadow++
    }
  }
  return darkOrShadow
}

async function readShadowVars(page: Page) {
  return page.evaluate(() => {
    const sr = document.querySelector('[aria-label$="alert preview"] .fc-design-host')?.shadowRoot
    const card = sr?.querySelector<HTMLElement>('.fa')
    const title = sr?.querySelector<HTMLElement>('.fa-title')
    const ch = sr?.querySelector<HTMLElement>('.fa-title .ch')
    const stage = document.querySelector<HTMLElement>('[aria-label$="alert preview"]')
    if (!card || !title || !stage) return null
    return {
      sh: card.style.getPropertyValue('--sh'),
      gSh: card.style.getPropertyValue('--g-sh'),
      shRoom: card.style.getPropertyValue('--sh-room'),
      dataSh: card.dataset.sh ?? null,
      chPadL: ch ? parseFloat(getComputedStyle(ch).paddingLeft) : 0,
      stageBox: stage.getBoundingClientRect().toJSON(),
      titleBox: title.getBoundingClientRect().toJSON(),
    }
  })
}

async function setSlider(page: Page, name: string, value: number) {
  const slider = page.getByRole('slider', { name, exact: true })
  await slider.fill(String(value))
  await expect(slider).toHaveValue(String(value))
}

async function pickShadow(page: Page, label: 'None' | 'Soft' | 'Hard' | 'Glow') {
  const group = page.getByRole('radiogroup', { name: 'Shadow' })
  const lbl = group.locator('label').filter({ hasText: new RegExp(`^${label}$`) })
  await lbl.click()
  await expect(lbl.locator('input[type="radio"]')).toBeChecked()
}

async function expectShadowChecked(page: Page, label: 'None' | 'Soft' | 'Hard' | 'Glow') {
  const group = page.getByRole('radiogroup', { name: 'Shadow' })
  await expect(
    group
      .locator('label')
      .filter({ hasText: new RegExp(`^${label}$`) })
      .locator('input[type="radio"]'),
  ).toBeChecked()
}

async function waitForTitleSettled(page: Page) {
  await expect
    .poll(async () => {
      return page.evaluate(() => {
        const sr = document.querySelector(
          '[aria-label$="alert preview"] .fc-design-host',
        )?.shadowRoot
        if (!sr) return false
        const title = sr.querySelector<HTMLElement>('.fa-title')
        if (!title || parseFloat(getComputedStyle(title).opacity) < 0.95) return false
        const chars = Array.from(title.querySelectorAll<HTMLElement>('.ch'))
        return (
          chars.length > 5 && chars.every((c) => parseFloat(getComputedStyle(c).opacity) > 0.95)
        )
      })
    })
    .toBe(true)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(100)
}

async function setSkyBackdrop(page: Page) {
  await page.getByRole('button', { name: 'More backdrops' }).click()
  const hex = page.getByRole('textbox', { name: 'Backdrop colour', exact: true })
  await hex.fill('#9ec3df')
  await hex.press('Enter')
  await page.getByRole('button', { name: 'More backdrops' }).click()
}

test.describe('Detailed alert text shadow (1214)', () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })

  test('sliders update drawn shadow, presets clear shadow_style, outline 0 keeps readable shadow, None stays None, and save/reload keeps it', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    // Pick Soft to start from preset values (14, 2, 90, 55) then edit sliders.
    await pickShadow(page, 'Soft')
    await expect(page.getByRole('slider', { name: 'Blur', exact: true })).toHaveValue('14')
    await expect(page.getByRole('slider', { name: 'Distance', exact: true })).toHaveValue('2')
    await expect(page.getByRole('slider', { name: 'Angle', exact: true })).toHaveValue('90')
    await expect(page.getByRole('slider', { name: 'Strength', exact: true })).toHaveValue('55')

    await setSlider(page, 'Blur', 24)
    await setSlider(page, 'Distance', 12)
    await setSlider(page, 'Angle', 0)
    await setSlider(page, 'Strength', 85)
    await page.getByRole('textbox', { name: 'Colour hex', exact: true }).fill('#ff0044')

    await expect
      .poll(async () => (await readShadowVars(page))?.gSh)
      .toBe('12px 0px 24px rgb(255 0 68 / 0.85)')
    await expect.poll(async () => (await readShadowVars(page))?.shRoom).toBe('36px')

    // Setting Distance to 0 hides Angle.
    await setSlider(page, 'Distance', 0)
    await expect(page.getByRole('slider', { name: 'Angle', exact: true })).toHaveCount(0)

    // Choosing a quick pick clears shadow_style and draws the preset.
    await pickShadow(page, 'Hard')
    await expect(page.getByRole('slider', { name: 'Blur', exact: true })).toHaveValue('0')
    await expect(page.getByRole('slider', { name: 'Distance', exact: true })).toHaveValue('4.2')
    await expect(page.getByRole('slider', { name: 'Angle', exact: true })).toHaveValue('45')
    await expect(page.getByRole('slider', { name: 'Strength', exact: true })).toHaveValue('90')
    await expect
      .poll(async () => (await readShadowVars(page))?.gSh)
      .toBe('3px 3px 0 rgb(0 0 0 / 0.9)')
    await expect.poll(async () => (await readShadowVars(page))?.shRoom).toBe('')

    // Save custom shadow_style, verify schema 6 in demo store, and reload design from another route.
    await setSlider(page, 'Blur', 18)
    await setSlider(page, 'Distance', 6)
    await setSlider(page, 'Angle', 135)
    await setSlider(page, 'Strength', 75)

    const actions = page.getByTestId('alerts-header-actions')
    await actions.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    await actions.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(actions.getByRole('button', { name: 'Applied', exact: true })).toBeDisabled()

    const saved = await demo<{
      schema: number
      shadow: string
      shadow_style?: {
        color: string
        opacity: number
        blur: number
        distance: number
        angle: number
      }
    }>(
      page,
      `((d) => {
        const mine = d.designs.all().find((x) => !x.built_in && x.kind === 'alert');
        const look = mine.content.events.follow.variations[0].look;
        return { schema: mine.schema, shadow: look.shadow, shadow_style: look.shadow_style };
      })`,
    )
    expect(saved.schema).toBe(6)
    expect(saved.shadow).toBe('hard')
    expect(saved.shadow_style).toEqual({
      color: '#000000',
      opacity: 75,
      blur: 18,
      distance: 6,
      angle: 135,
    })

    // Navigate away and back (re-fetches from DemoEngine, keeping the saved shadow_style).
    await page.getByRole('link', { name: 'Designs' }).click()
    await expect(page.getByRole('heading', { name: 'Designs' })).toBeVisible()
    await page.getByRole('link', { name: 'Alerts', exact: true }).click()
    await layoutSettled(page)

    await expect(page.getByRole('slider', { name: 'Blur', exact: true })).toHaveValue('18')
    await expect(page.getByRole('slider', { name: 'Distance', exact: true })).toHaveValue('6')
    await expect(page.getByRole('slider', { name: 'Angle', exact: true })).toHaveValue('135')
    await expect(page.getByRole('slider', { name: 'Strength', exact: true })).toHaveValue('75')
    await expect.poll(async () => (await readShadowVars(page))?.shRoom).toBe('24px')

    // Outline -> 0 while Shadow is None sets readable shadow, keeping white words readable on white.
    await pickShadow(page, 'None')
    await expect(page.getByRole('slider', { name: 'Blur', exact: true })).toHaveCount(0)
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await setSlider(page, 'Outline', 0)

    await expectShadowChecked(page, 'Soft')
    await expect(page.getByRole('slider', { name: 'Blur', exact: true })).toHaveValue(
      String(DEFAULT_READABLE_SHADOW.blur),
    )
    await expect(page.getByRole('slider', { name: 'Distance', exact: true })).toHaveValue(
      String(DEFAULT_READABLE_SHADOW.distance),
    )
    await expect(page.getByRole('slider', { name: 'Angle', exact: true })).toHaveValue(
      String(DEFAULT_READABLE_SHADOW.angle),
    )
    await expect(page.getByRole('slider', { name: 'Strength', exact: true })).toHaveValue(
      String(DEFAULT_READABLE_SHADOW.opacity),
    )
    await expect
      .poll(async () => (await readShadowVars(page))?.sh)
      .toBe('0px 1.5px 5px rgb(0 0 0 / 1)')

    const stage = page.locator('[aria-label$="alert preview"]')
    const varsReadable = (await readShadowVars(page))!
    const shotReadable = await stage.screenshot()
    expect(
      countNonWhiteInTitle(shotReadable, varsReadable.stageBox, varsReadable.titleBox),
    ).toBeGreaterThan(200)

    // Picking None afterwards keeps Shadow None at Outline 0.
    await pickShadow(page, 'None')
    await expect(page.getByRole('slider', { name: 'Outline', exact: true })).toHaveValue('0')
    await expect.poll(async () => (await readShadowVars(page))?.sh).toBe('none')
    await expect(page.getByRole('slider', { name: 'Blur', exact: true })).toHaveCount(0)
  })

  test('renders WebKit 1x comparison shots (outline 3 + shadow, outline 0 + readable shadow, big shadow)', async ({
    page,
  }, testInfo) => {
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    // Pick Spark buddy (character grid sets default readable shadow + outline 3).
    await page
      .getByRole('radiogroup', { name: 'Character' })
      .getByRole('radio', { name: 'Spark buddy' })
      .click()
    await layoutSettled(page)
    await expectShadowChecked(page, 'Soft')
    await expect
      .poll(async () => (await readShadowVars(page))?.gSh)
      .toBe('0px 1.5px 5px rgb(0 0 0 / 1)')

    const stage = page.locator('[aria-label$="alert preview"]')

    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForTitleSettled(page)
    await testInfo.attach(`h3-${engine}-ol3-white`, {
      body: await stage.screenshot(),
      contentType: 'image/png',
    })

    await setSkyBackdrop(page)
    await waitForTitleSettled(page)
    await testInfo.attach(`h3-${engine}-ol3-sky`, {
      body: await stage.screenshot(),
      contentType: 'image/png',
    })

    await page.getByRole('button', { name: 'Backdrop black' }).click()
    await waitForTitleSettled(page)
    await testInfo.attach(`h3-${engine}-ol3-dark`, {
      body: await stage.screenshot(),
      contentType: 'image/png',
    })

    // Move Outline to 0 (keeps readable shadow) and capture on white, sky, dark.
    await pickShadow(page, 'None')
    await setSlider(page, 'Outline', 0)

    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForTitleSettled(page)
    await testInfo.attach(`h3-${engine}-ol0-white`, {
      body: await stage.screenshot(),
      contentType: 'image/png',
    })

    await setSkyBackdrop(page)
    await waitForTitleSettled(page)
    await testInfo.attach(`h3-${engine}-ol0-sky`, {
      body: await stage.screenshot(),
      contentType: 'image/png',
    })

    await page.getByRole('button', { name: 'Backdrop black' }).click()
    await waitForTitleSettled(page)
    await testInfo.attach(`h3-${engine}-ol0-dark`, {
      body: await stage.screenshot(),
      contentType: 'image/png',
    })

    // Big blur + distance shot on white to inspect overflow room without square clipping.
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await setSlider(page, 'Blur', 32)
    await setSlider(page, 'Distance', 24)
    await setSlider(page, 'Angle', 45)
    await setSlider(page, 'Strength', 90)
    await waitForTitleSettled(page)
    await testInfo.attach(`h3-${engine}-big-shadow`, {
      body: await stage.screenshot(),
      contentType: 'image/png',
    })

    // Also verify 375px phone layout works with no horizontal overflow.
    await page.setViewportSize({ width: 375, height: 812 })
    await layoutSettled(page)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  })
})
