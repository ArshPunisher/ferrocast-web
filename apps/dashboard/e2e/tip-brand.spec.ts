import { deflateSync } from 'node:zlib'
import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { fault, frames, open, settled } from './helpers'

// Pro tip page branding and goal page on the Tips screen (API.md §9.2). The demo starts
// like the real relay today (off sale, no Pro); `?pro=` switches it.
const PRO = 'autoplay=0&latency=0&pro=active&pro_features=on'
const brand = (page: Page) => page.locator('#tip-brand')
const goal = (page: Page) => page.locator('#tip-goal')
const preview = (page: Page) => page.getByTestId('tip-preview')

type Panel = 'profile' | 'about' | 'pay' | 'goal' | 'address'

async function openPanel(page: Page, panel: Panel): Promise<void> {
  if (panel === 'address') {
    await page
      .getByTestId('page-link-pill')
      .getByRole('button', { name: /Open your own address settings/ })
      .click()
    await expect(page.locator('#tip-domain')).toBeVisible()
    return
  }
  await preview(page).locator(`[data-edit="${panel}"]`).click()
  const target = panel === 'pay' ? '#tip-providers' : panel === 'goal' ? '#tip-goal' : '#tip-page'
  await expect(page.locator(target)).toBeVisible()
}

async function openSwatch(page: Page, name: 'Background' | 'Text' | 'Accent') {
  await brand(page).getByRole('button', { name, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: `${name} colour` })
  await expect(dialog).toBeVisible()
  return dialog
}

/** A 4 × 4 PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAEElEQVR4nGP438AARwzEcQB+ohfxXaFgBQAAAABJRU5ErkJggg==',
  'base64',
)

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (const b of buf) {
    c ^= b
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0)
  }
  return (c ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const tag = Buffer.from(type)
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([tag, data])), 0)
  return Buffer.concat([len, tag, data, crc])
}

function makeSolidPng(width: number, height: number): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const stride = 1 + width * 3
  const raw = Buffer.alloc(stride * height)
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0
    for (let x = 0; x < width; x++) {
      const i = y * stride + 1 + x * 3
      raw[i] = 220
      raw[i + 1] = 120
      raw[i + 2] = 40
    }
  }
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

test.describe('tips: Pro branding and goal', () => {
  test('hidden without Pro, one calm line while on sale', async ({ page }) => {
    await open(page, 'tips')
    // The editor panel starts closed on phones; the page preview is always there.
    await expect(page.getByTestId('tip-preview')).toBeVisible()
    await expect(brand(page)).toHaveCount(0)
    await expect(goal(page)).toHaveCount(0)
    await open(page, 'tips', 'autoplay=0&latency=0&pro=open&pro_features=on')
    await expect(brand(page).getByTestId('pro-line')).toContainText(
      'Runs on Ferrocast’s servers, part of Pro.',
    )
    await expect(brand(page).getByLabel('Background')).toHaveCount(0)
    await expect(preview(page)).not.toContainText('Add a goal')
    await preview(page).getByRole('button', { name: 'Upload photo' }).click()
    await expect(
      page.getByRole('status').filter({ hasText: 'Runs on Ferrocast’s servers, part of Pro.' }),
    ).toBeVisible()
  })

  test('colours: a live contrast note, the preview follows, and Save keeps them', async ({
    page,
  }) => {
    await open(page, 'tips', PRO)
    const b = brand(page)
    await expect(b.getByRole('group', { name: 'Page style' })).toBeVisible()
    const bgPop = await openSwatch(page, 'Background')
    await bgPop.getByLabel('Background', { exact: true }).fill('#202020')
    const textPop = await openSwatch(page, 'Text')
    await textPop.getByLabel('Text', { exact: true }).fill('#555555')
    await expect(textPop.getByTestId('contrast-note')).toContainText('Text adjusts to')
    await expect(textPop.getByTestId('contrast-note')).toContainText(/4\.[5-9]:1/)
    await expect(preview(page)).toHaveCSS('color', /rgb\(1[3-9]\d|rgb\(2\d\d/)
    const accentPop = await openSwatch(page, 'Accent')
    await accentPop.getByLabel('Accent', { exact: true }).fill('#zz')
    await expect(accentPop.getByText('Use a hex colour like #3461F5.')).toBeVisible()
    await accentPop.getByLabel('Accent', { exact: true }).fill('#FFA424')
    await b.getByRole('button', { name: 'Save colours' }).click()
    await expect(page.getByText('Colours saved. Your tip page uses them now.')).toBeVisible()
    await expect(b.getByRole('button', { name: 'Default colours' })).toBeVisible()
    await b.getByRole('button', { name: 'Default colours' }).click()
    await expect(page.getByText('Back to the default colours.')).toBeVisible()
    const resetBgPop = await openSwatch(page, 'Background')
    await expect(resetBgPop.getByLabel('Background', { exact: true })).toHaveValue('#f3f4f7')
  })

  test('pictures: wrong type and too big are refused with the reason, a PNG shows in the preview', async ({
    page,
    browserName,
  }) => {
    await open(page, 'tips', PRO)
    const pv = preview(page)
    await pv
      .getByTestId('file-avatar')
      .setInputFiles({ name: 'a.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a') })
    await expect(page.getByRole('alert')).toContainText(/Avatars can be PNG, JPEG or WebP\./)
    await pv
      .getByTestId('file-avatar')
      .setInputFiles({ name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(10_000_001) })
    await expect(page.getByRole('alert').first()).toContainText('Avatars can be up to 10 MB.')
    // Undecodable image bytes are refused in the crop dialog before upload.
    await pv
      .getByTestId('file-banner')
      .setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: Buffer.from('not a png') })
    const badDialog = page.getByRole('dialog', { name: 'Crop banner' })
    await expect(badDialog.getByRole('alert')).toContainText(
      "This image can't be opened. Use PNG, JPEG or WebP.",
    )
    await badDialog.getByRole('button', { name: 'Close', exact: true }).last().click()
    await expect(badDialog).toBeHidden()
    await pv
      .getByTestId('file-avatar')
      .setInputFiles({ name: 'me.png', mimeType: 'image/png', buffer: PNG })
    const cropDialog = page.getByRole('dialog', { name: 'Crop photo' })
    await expect(cropDialog).toBeVisible()
    await expect(cropDialog.getByRole('button', { name: 'Zoom in' })).toHaveCount(0)
    await expect(cropDialog.getByRole('button', { name: 'Zoom out' })).toHaveCount(0)

    const cropArea = cropDialog.getByLabel('Crop area')
    await expect(cropArea).toBeVisible()
    await expect(cropArea).not.toHaveAttribute('role', 'slider')
    await expect(cropDialog.locator('[data-crop-circle-guide]')).toBeVisible()
    await frames(page, 2)

    if (browserName === 'chromium') {
      await settled(page)
      const axe = await new AxeBuilder({ page }).include('dialog[open]').analyze()
      expect(axe.violations).toEqual([])
    }

    const seHandle = cropDialog.locator('[data-handle="se"]')
    const seBox = (await seHandle.boundingBox())!
    expect(seBox.width).toBeGreaterThanOrEqual(44)
    expect(seBox.height).toBeGreaterThanOrEqual(44)

    const initial = (await cropArea.boundingBox())!
    expect(Math.abs(initial.width - initial.height)).toBeLessThanOrEqual(1.5)

    // Drag SE corner inward: box shrinks in 1:1 ratio while NW corner stays fixed.
    await page.mouse.move(seBox.x + seBox.width / 2, seBox.y + seBox.height / 2)
    await page.mouse.down()
    await page.mouse.move(seBox.x + seBox.width / 2 - 80, seBox.y + seBox.height / 2 - 80, {
      steps: 5,
    })
    await page.mouse.up()
    await frames(page, 2)

    const resized = (await cropArea.boundingBox())!
    expect(resized.width).toBeLessThan(initial.width - 40)
    expect(Math.abs(resized.width - resized.height)).toBeLessThanOrEqual(1.5)
    expect(Math.abs(resized.x - initial.x)).toBeLessThanOrEqual(2)
    expect(Math.abs(resized.y - initial.y)).toBeLessThanOrEqual(2)

    // Drag inside the crop box to reposition without resizing.
    await page.mouse.move(resized.x + resized.width / 2, resized.y + resized.height / 2)
    await page.mouse.down()
    await page.mouse.move(resized.x + resized.width / 2 + 24, resized.y + resized.height / 2 + 20, {
      steps: 4,
    })
    await page.mouse.up()
    await frames(page, 2)

    const moved = (await cropArea.boundingBox())!
    expect(moved.x).toBeGreaterThan(resized.x + 15)
    expect(moved.y).toBeGreaterThan(resized.y + 12)
    expect(Math.abs(moved.width - resized.width)).toBeLessThanOrEqual(1.5)

    // Keyboard controls on the focused crop area: Shift+Arrow moves 20px, - shrinks, = grows.
    await cropArea.focus()
    await page.keyboard.press('Shift+ArrowLeft')
    await frames(page, 2)
    const keyMoved = (await cropArea.boundingBox())!
    expect(Math.abs(moved.x - keyMoved.x - 20)).toBeLessThanOrEqual(2)

    await page.keyboard.press('-')
    await frames(page, 2)
    const keyShrunk = (await cropArea.boundingBox())!
    expect(keyShrunk.width).toBeLessThan(keyMoved.width - 4)

    await page.keyboard.press('=')
    await frames(page, 2)
    const keyGrown = (await cropArea.boundingBox())!
    expect(keyGrown.width).toBeGreaterThan(keyShrunk.width + 4)

    // Wheel scales the box around its centre.
    await page.mouse.move(keyGrown.x + keyGrown.width / 2, keyGrown.y + keyGrown.height / 2)
    await page.mouse.wheel(0, 120)
    await frames(page, 2)
    const wheeled = (await cropArea.boundingBox())!
    expect(wheeled.width).toBeLessThan(keyGrown.width - 4)

    await cropDialog.getByRole('button', { name: 'Save' }).click()
    await expect(cropDialog).toBeHidden()
    await expect(page.getByText('Photo saved.')).toBeVisible()
    await expect(pv.locator('img')).toHaveCount(1)
    await pv.getByRole('button', { name: 'Change photo' }).click()
    await page.getByRole('menuitem', { name: 'Remove' }).click()
    await expect(pv.locator('img')).toHaveCount(0)
  })

  test('a 413 from the relay shows next to the picture', async ({ page }) => {
    await open(page, 'tips', PRO)
    await fault(page, {
      path: '/api/v1/tips/brand/banner',
      method: 'PUT',
      status: 413,
      code: 'too_large',
      message: 'Banners can be up to 10 MB.',
      hint: 'Make the file smaller (or export it as JPEG) and try again.',
    })
    await preview(page)
      .getByTestId('file-banner')
      .setInputFiles({ name: 'b.png', mimeType: 'image/png', buffer: PNG })
    const cropDialog = page.getByRole('dialog', { name: 'Crop banner' })
    await expect(cropDialog).toBeVisible()
    const cropArea = cropDialog.getByLabel('Crop area')
    await expect(cropArea).toBeVisible()
    await expect(cropDialog.locator('[data-crop-circle-guide]')).toHaveCount(0)
    await frames(page, 2)
    const box = (await cropArea.boundingBox())!
    expect(Math.abs(box.width / box.height - 3)).toBeLessThan(0.05)

    const panelBox = (await cropDialog.locator('[data-over-preview]').boundingBox())!
    const vw = page.viewportSize()?.width ?? 1440
    if (vw >= 640) {
      expect(panelBox.width).toBeGreaterThanOrEqual(700)
    } else {
      expect(panelBox.width).toBeGreaterThanOrEqual(vw - 2)
    }

    await cropDialog.getByRole('button', { name: 'Save' }).click()
    await expect(cropDialog.getByRole('alert')).toContainText('Banners can be up to 10 MB.')
    await cropDialog.getByRole('button', { name: 'Cancel' }).click()
  })

  test('crop: saves 3:1 banner without upscaling, restores focus on Escape, and works at 375 px with pinch', async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'tips', PRO)
    const pv = preview(page)

    // Focus return on Escape.
    const avatarBtn = pv.getByRole('button', { name: 'Upload photo' })
    await pv
      .getByTestId('file-avatar')
      .setInputFiles({ name: 'wide.png', mimeType: 'image/png', buffer: makeSolidPng(240, 120) })
    const photoDialog = page.getByRole('dialog', { name: 'Crop photo' })
    await expect(photoDialog.getByLabel('Crop area')).toBeVisible()
    const panel = (await photoDialog.locator('[data-over-preview]').boundingBox())!
    expect(panel.width).toBeGreaterThanOrEqual(373)

    // Two-finger pinch shrinks and then expands the crop box around its centre.
    const cropArea = photoDialog.getByLabel('Crop area')
    await frames(page, 2)
    const beforePinch = (await cropArea.boundingBox())!
    await page.evaluate(
      ({ cx, cy }) => {
        const target = document.querySelector('[data-crop-box]')
        if (!target) throw new Error('missing crop box')
        const fire = (type: string, id: number, x: number, y: number) =>
          target.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              pointerId: id,
              pointerType: 'touch',
              clientX: x,
              clientY: y,
            }),
          )
        fire('pointerdown', 101, cx - 60, cy)
        fire('pointerdown', 102, cx + 60, cy)
        fire('pointermove', 101, cx - 30, cy)
        fire('pointermove', 102, cx + 30, cy)
        fire('pointerup', 101, cx - 30, cy)
        fire('pointerup', 102, cx + 30, cy)
      },
      {
        cx: beforePinch.x + beforePinch.width / 2,
        cy: beforePinch.y + beforePinch.height / 2,
      },
    )
    await frames(page, 2)
    const afterPinch = (await cropArea.boundingBox())!
    expect(afterPinch.width).toBeLessThan(beforePinch.width - 20)

    await page.keyboard.press('Escape')
    await expect(photoDialog).toBeHidden()
    await expect(avatarBtn).toBeFocused()

    // Save a cropped 3:1 banner from a 240x120 image -> never upscaled (width <= 240, exact 3:1).
    await pv
      .getByTestId('file-banner')
      .setInputFiles({ name: 'banner.png', mimeType: 'image/png', buffer: makeSolidPng(240, 120) })
    const bannerDialog = page.getByRole('dialog', { name: 'Crop banner' })
    await expect(bannerDialog.getByLabel('Crop area')).toBeVisible()
    await bannerDialog.getByRole('button', { name: 'Save' }).click()
    await expect(bannerDialog).toBeHidden()
    await expect(page.getByText('Banner saved.')).toBeVisible()

    const bannerDims = await pv
      .locator('img')
      .first()
      .evaluate(async (img: HTMLImageElement) => {
        await img.decode()
        return { w: img.naturalWidth, h: img.naturalHeight }
      })
    expect(bannerDims.w).toBeGreaterThan(0)
    expect(bannerDims.w).toBeLessThanOrEqual(240)
    expect(bannerDims.w).toBe(bannerDims.h * 3)
  })

  test('goal: start one, see progress and the link, then remove it', async ({ page }) => {
    await open(page, 'tips', PRO)
    await openPanel(page, 'goal')
    const g = goal(page)
    await g.getByRole('button', { name: 'Start goal' }).click()
    await expect(g.getByText('The goal title must be 1 to 60 characters.')).toBeVisible()
    await g.getByLabel('Goal', { exact: true }).fill('New microphone')
    await g.getByLabel('Target').fill('10,000')
    await expect(g.getByText('Only tips in INR count. Refunds come off.')).toBeVisible()
    await g.getByRole('button', { name: 'Start goal' }).click()
    await expect(page.getByText('Your goal page is up.')).toBeVisible()
    await expect(g.getByTestId('goal-progress')).toContainText('of ₹10,000')
    await expect(g.getByText(/\/goal$/)).toBeVisible()
    await expect(g.getByRole('button', { name: 'Copy link' })).toBeVisible()
    await expect(g.getByRole('button', { name: 'Copy for OBS' })).toBeVisible()
    await expect(preview(page)).toContainText('New microphone')
    await g.getByLabel('Currency').selectOption('USD')
    await expect(g.getByText('Changing to USD starts the count again.')).toBeVisible()
    await g.getByLabel('Currency').selectOption('INR')
    await g.getByRole('button', { name: 'Remove goal' }).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Remove' }).click()
    await expect(page.getByText('Goal page removed.')).toBeVisible()
    await expect(g.getByRole('button', { name: 'Start goal' })).toBeVisible()
  })

  test('402 and offline reach the streamer as plain messages', async ({ page }) => {
    await open(page, 'tips', PRO)
    await fault(page, {
      path: '/api/v1/tips/brand',
      method: 'PUT',
      status: 402,
      code: 'pro_required',
      message: 'This runs on Ferrocast’s servers and is part of Pro.',
      hint: 'See Settings › Pro.',
    })
    const bgPop = await openSwatch(page, 'Background')
    await bgPop.getByLabel('Background', { exact: true }).fill('#111111')
    await brand(page).getByRole('button', { name: 'Save colours' }).click()
    await expect(
      page.getByText('This runs on Ferrocast’s servers and is part of Pro.'),
    ).toBeVisible()
    await page.evaluate(() => window.__ferrocastDemo?.setOffline(true))
    await openPanel(page, 'goal')
    await goal(page).getByLabel('Goal', { exact: true }).fill('Mic')
    await goal(page).getByLabel('Target').fill('500')
    await goal(page).getByRole('button', { name: 'Start goal' }).click()
    await expect(
      page.getByText('Can’t reach Ferrocast.').or(page.getByText("Can't reach Ferrocast.")).first(),
    ).toBeVisible()
    await page.evaluate(() => window.__ferrocastDemo?.setOffline(false))
  })

  test('has no accessibility violations', async ({ page, browserName }) => {
    test.skip(browserName !== 'chromium')
    await open(page, 'tips', PRO)
    await expect(brand(page)).toBeVisible()
    const bgPop = await openSwatch(page, 'Background')
    await settled(page)
    let r = await new AxeBuilder({ page })
      .include('#tip-brand')
      .include('[aria-label="Background colour"]')
      .analyze()
    expect(r.violations).toEqual([])
    await bgPop.getByRole('button', { name: 'Close colour picker' }).click()
    await openPanel(page, 'goal')
    await expect(goal(page).getByLabel('Goal', { exact: true })).toBeVisible()
    await settled(page)
    r = await new AxeBuilder({ page }).include('#tip-brand').include('#tip-goal').analyze()
    expect(r.violations).toEqual([])
  })
})

test.describe('tips: Pro sections at 375 px', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('fit the phone width', async ({ page }) => {
    await open(page, 'tips', PRO)
    await expect(brand(page)).toBeVisible()
    await expect
      .poll(async () => {
        const box = await brand(page).boundingBox()
        return Boolean(box && box.x >= 0 && box.x + box.width <= 375)
      })
      .toBe(true)
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      )
      .toBe(false)
    await openPanel(page, 'goal')
    await settled(page)
    await goal(page).scrollIntoViewIfNeeded()
    await expect
      .poll(async () => {
        const box = await goal(page).boundingBox()
        return Boolean(box && box.x >= 0 && box.x + box.width <= 375)
      })
      .toBe(true)
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ),
      )
      .toBe(false)
  })
})
