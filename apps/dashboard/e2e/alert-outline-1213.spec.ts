import { expect, test, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { demo, open } from './helpers'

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

function rgbAt(img: PngImage, x: number, y: number): [number, number, number] {
  const ix = Math.max(0, Math.min(img.w - 1, Math.round(x)))
  const iy = Math.max(0, Math.min(img.h - 1, Math.round(y)))
  const i = (iy * img.w + ix) * img.ch
  return [img.px[i]!, img.px[i + 1]!, img.px[i + 2]!]
}

function isDarkPx(r: number, g: number, b: number, maxLum = 95): boolean {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < maxLum
}

function isOrangePx(r: number, g: number, b: number): boolean {
  return r > 180 && g > 100 && g < 210 && b < 90
}

function isWhitePx(r: number, g: number, b: number): boolean {
  return r > 225 && g > 225 && b > 225
}

function saveShot(name: string, buf: Buffer) {
  const dir = process.env.OUTA_DIR
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  const tag = process.env.OUTA_TAG ? `${process.env.OUTA_TAG}-` : ''
  writeFileSync(join(dir, `${tag}${name}.png`), buf)
}

interface Box {
  left: number
  top: number
  right: number
  bottom: number
  width: number
  height: number
}

function countDarkInBox(img: PngImage, origin: Box, box: Box, pad = 6, maxLum = 95) {
  const sx = img.w / origin.width
  const sy = img.h / origin.height
  const x0 = Math.max(0, Math.floor((box.left - origin.left - pad) * sx))
  const x1 = Math.min(img.w - 1, Math.ceil((box.right - origin.left + pad) * sx))
  const y0 = Math.max(0, Math.floor((box.top - origin.top - pad) * sy))
  const y1 = Math.min(img.h - 1, Math.ceil((box.bottom - origin.top + pad) * sy))
  const midX = (x0 + x1) / 2
  const midY = (y0 + y1) / 2
  let total = 0
  let left = 0
  let right = 0
  let top = 0
  let bottom = 0
  let orange = 0
  let nonWhite = 0
  let midGrey = 0
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const [r, g, b] = rgbAt(img, x, y)
      const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
      if (!isWhitePx(r, g, b)) nonWhite++
      if (isOrangePx(r, g, b)) orange++
      if (lum >= 110 && lum <= 225) midGrey++
      if (isDarkPx(r, g, b, maxLum)) {
        total++
        if (x < midX) left++
        else right++
        if (y < midY) top++
        else bottom++
      }
    }
  }
  return {
    total,
    left,
    right,
    top,
    bottom,
    orange,
    nonWhite,
    midGrey,
    w: x1 - x0 + 1,
    h: y1 - y0 + 1,
  }
}

async function getAlertStage(page: Page) {
  return page.locator('[aria-label$="alert preview"]')
}

async function readAlertBoxes(page: Page) {
  return page.evaluate(() => {
    const stage = document.querySelector('[aria-label$="alert preview"]')!
    const sr = stage.querySelector('.fc-design-host')?.shadowRoot
    if (!sr) return null
    const title = sr.querySelector<HTMLElement>('.fa-title')
    const text = sr.querySelector<HTMLElement>('.fa-text')
    const media = sr.querySelector<HTMLElement>('.fa-media')
    const chars = Array.from(sr.querySelectorAll<HTMLElement>('.fa-title .ch')).map((c) => {
      const r = c.getBoundingClientRect()
      const anims = c.getAnimations().map((a) => ({
        name: (a as CSSAnimation).animationName ?? '',
        t: Number(a.currentTime ?? 0),
        state: a.playState,
      }))
      return {
        ch: c.textContent ?? '',
        hl: !!c.closest('.hl'),
        rect: {
          left: r.left,
          top: r.top,
          right: r.right,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        },
        anims,
      }
    })
    const svg = sr.querySelector<SVGSVGElement>('.fa-media svg')
    const bodyG = sr.querySelector<SVGGElement>('.d1 .body, .sk-head')
    return {
      stage: stage.getBoundingClientRect().toJSON() as Box,
      title: title?.getBoundingClientRect().toJSON() as Box | undefined,
      text: text?.getBoundingClientRect().toJSON() as Box | undefined,
      media: media?.getBoundingClientRect().toJSON() as Box | undefined,
      svg: svg?.getBoundingClientRect().toJSON() as Box | undefined,
      bodyG: bodyG?.getBoundingClientRect().toJSON() as Box | undefined,
      font: title ? getComputedStyle(title).fontFamily : '',
      fontSize: title ? parseFloat(getComputedStyle(title).fontSize) : 0,
      chars,
    }
  })
}

async function setOutlinePx(page: Page, px: number) {
  const slider = page.getByRole('slider', { name: 'Outline' })
  await slider.fill(String(px))
  await expect(slider).toHaveValue(String(px))
}

async function pickCharacter(page: Page, label: string) {
  const group = page.getByRole('radiogroup', { name: 'Character' })
  await group.getByRole('radio', { name: label }).click()
  await expect(group.getByRole('radio', { name: label })).toHaveAttribute('aria-checked', 'true')
}

async function pickShadow(page: Page, label: 'None' | 'Soft' | 'Hard' | 'Glow') {
  const group = page.getByRole('radiogroup', { name: 'Shadow' })
  const lbl = group.locator('label').filter({ hasText: new RegExp(`^${label}$`) })
  await lbl.click()
  await expect(lbl.locator('input[type="radio"]')).toBeChecked()
}

async function toggleLongName(page: Page) {
  await page.getByRole('button', { name: /^More test options/ }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Long name' }).click()
}

async function pauseStageAnimations(page: Page) {
  await page.evaluate(() => {
    const sr = document.querySelector('[aria-label$="alert preview"] .fc-design-host')?.shadowRoot
    if (!sr) return
    sr.querySelector('.fa-stage')?.classList.add('is-paused')
    const frozen: Animation[] = []
    for (const a of sr.getAnimations()) {
      if (a.playState === 'running') {
        a.pause()
        frozen.push(a)
      }
    }
    ;(window as unknown as { __frozenAnims?: Animation[] }).__frozenAnims = frozen
  })
}

async function resumeStageAnimations(page: Page) {
  await page.evaluate(() => {
    const sr = document.querySelector('[aria-label$="alert preview"] .fc-design-host')?.shadowRoot
    sr?.querySelector('.fa-stage')?.classList.remove('is-paused')
    const w = window as unknown as { __frozenAnims?: Animation[] }
    for (const a of w.__frozenAnims ?? []) a.play()
    w.__frozenAnims = []
  })
}

async function waitForAlertSettled(page: Page) {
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
          chars.length > 5 &&
          getComputedStyle(title).fontFamily.toLowerCase().includes('montserrat') &&
          chars.every((c) => parseFloat(getComputedStyle(c).opacity) > 0.95)
        )
      })
    })
    .toBe(true)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(150)
}

test.describe('Alert character outline, clip, shadow, plate (1213)', () => {
  test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 })

  test('A1: Outline 0px draws zero dark outline pixels on white backdrop; 3px draws clear outline', async ({
    page,
  }, testInfo) => {
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await pickCharacter(page, 'Spark buddy')
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForAlertSettled(page)
    // Character picks add the small readable shadow; turn Shadow to None so A1 checks OUTLINE only.
    await pickShadow(page, 'None')

    // Default 3px on white backdrop
    const stage = await getAlertStage(page)
    await pauseStageAnimations(page)
    const boxes3 = (await readAlertBoxes(page))!
    const shot3 = await stage.screenshot()
    await resumeStageAnimations(page)
    saveShot(`${engine}-A1-outline3`, shot3)
    const img3 = decodePng(shot3)
    const stats3 = countDarkInBox(img3, boxes3.stage, boxes3.title!, 8)
    expect(stats3.total, `${engine} outline 3px must have dark outline pixels`).toBeGreaterThan(200)

    // Set Outline to 0px, then pick Shadow None last (moving outline to 0 with None sets readable shadow).
    await setOutlinePx(page, 0)
    await pickShadow(page, 'None')
    await page.waitForTimeout(400)
    await pauseStageAnimations(page)
    const boxes0 = (await readAlertBoxes(page))!
    const shot0 = await stage.screenshot()
    await resumeStageAnimations(page)
    saveShot(`${engine}-A1-outline0`, shot0)
    const img0 = decodePng(shot0)
    const stats0 = countDarkInBox(img0, boxes0.stage, boxes0.title!, 8, 120)
    expect(
      stats0.total,
      `${engine} outline 0px on white backdrop must have NO dark outline pixels (got ${stats0.total})`,
    ).toBe(0)
  })

  test('A2: Every letter keeps a uniform 4-sided outline before, during and after wave without neighbour overlap or width shift', async ({
    page,
  }, testInfo) => {
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await pickCharacter(page, 'Spark buddy')
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForAlertSettled(page)

    await pauseStageAnimations(page)
    const baselineBoxes = (await readAlertBoxes(page))!
    await resumeStageAnimations(page)
    const baselineTitleWidth = baselineBoxes.title!.width
    const baselineLineTops = new Set(baselineBoxes.chars.map((c) => Math.round(c.rect.top / 10)))

    // Play once and sample at multiple timestamps covering arrival, wave, and rest
    await page.getByRole('button', { name: 'Play once', exact: true }).click()
    const stage = await getAlertStage(page)
    const samplesMs = [1400, 1900, 2400, 3200, 4200]
    const perLetterMinDark: number[] = []

    for (let s = 0; s < samplesMs.length; s++) {
      const target = samplesMs[s]!
      const prev = s === 0 ? 0 : samplesMs[s - 1]!
      await page.waitForTimeout(target - prev)
      await pauseStageAnimations(page)
      const boxes = (await readAlertBoxes(page))!
      const shot = await stage.screenshot()
      await resumeStageAnimations(page)
      saveShot(`${engine}-A2-t${target}`, shot)
      const img = decodePng(shot)

      // Check each non-space letter in "NovaRiver just followed!"
      const nonSpace = boxes.chars.filter((c) => c.ch.trim().length > 0)
      for (const ch of nonSpace) {
        const stats = countDarkInBox(img, boxes.stage, ch.rect, 4)
        perLetterMinDark.push(stats.total)
        // Every side of every letter must have dark outline pixels
        expect(
          stats.left,
          `${engine} t=${target}ms '${ch.ch}' missing left outline`,
        ).toBeGreaterThan(2)
        expect(
          stats.right,
          `${engine} t=${target}ms '${ch.ch}' missing right outline`,
        ).toBeGreaterThan(2)
        expect(stats.top, `${engine} t=${target}ms '${ch.ch}' missing top outline`).toBeGreaterThan(
          2,
        )
        expect(
          stats.bottom,
          `${engine} t=${target}ms '${ch.ch}' missing bottom outline`,
        ).toBeGreaterThan(2)
      }

      // Check no dramatic drop/spike between animated and resting letters in the same frame:
      // Compare white letters "j u s t f o l l o w e d" against each other (similar stroke area)
      const bodyLetters = nonSpace.filter((c) => !c.hl && c.ch !== '!')
      const counts = bodyLetters.map((c) => countDarkInBox(img, boxes.stage, c.rect, 4).total)
      const minC = Math.min(...counts)
      const maxC = Math.max(...counts)
      // An 'i'/'l'/'j'/'t' is narrower than 'o'/'w'/'d', so ratio max/min for whole letters
      // with even stroke is ~2.5x; broken WebKit outline is >5x or drops near 0!
      expect(
        minC,
        `${engine} t=${target}ms body letter dark outline min=${minC} counts=${JSON.stringify(counts)}`,
      ).toBeGreaterThan(15)
      expect(
        maxC / Math.max(1, minC),
        `${engine} t=${target}ms huge outline mismatch between wave/rest letters: counts=${JSON.stringify(counts)}`,
      ).toBeLessThan(3.8)
    }

    // Line breaks and text width must remain stable
    await pauseStageAnimations(page)
    const afterBoxes = (await readAlertBoxes(page))!
    await resumeStageAnimations(page)
    expect(Math.abs(afterBoxes.title!.width - baselineTitleWidth)).toBeLessThan(2)
    const afterLineTops = new Set(afterBoxes.chars.map((c) => Math.round(c.rect.top / 10)))
    expect(afterLineTops.size).toBe(baselineLineTops.size)

    // Verify no neighbour letter's outline paints over another letter's fill:
    // Orange fill area of "NovaRiver" at 3px outline must match 0px outline (>= 92%).
    await page.getByRole('button', { name: 'Live', exact: true }).click()
    await page.waitForTimeout(1000)
    await pauseStageAnimations(page)
    const ol3Boxes = (await readAlertBoxes(page))!
    const ol3Shot = await stage.screenshot()
    await resumeStageAnimations(page)
    const ol3Img = decodePng(ol3Shot)
    const hlBox3 = ol3Boxes.chars.filter((c) => c.hl)
    const novaBox3: Box = {
      left: Math.min(...hlBox3.map((c) => c.rect.left)),
      top: Math.min(...hlBox3.map((c) => c.rect.top)),
      right: Math.max(...hlBox3.map((c) => c.rect.right)),
      bottom: Math.max(...hlBox3.map((c) => c.rect.bottom)),
      width: 0,
      height: 0,
    }
    const orange3 = countDarkInBox(ol3Img, ol3Boxes.stage, novaBox3, 2).orange
    await setOutlinePx(page, 0)
    await pickShadow(page, 'None')
    await page.waitForTimeout(300)
    await pauseStageAnimations(page)
    const ol0Boxes = (await readAlertBoxes(page))!
    const ol0Shot = await stage.screenshot()
    await resumeStageAnimations(page)
    const orange0 = countDarkInBox(decodePng(ol0Shot), ol0Boxes.stage, novaBox3, 2).orange
    expect(
      orange3,
      `${engine} outline=3px must not paint over neighbour orange fill (ol3=${orange3}, ol0=${orange0})`,
    ).toBeGreaterThanOrEqual(orange0 * 0.92)
    await setOutlinePx(page, 3)
    await page.waitForTimeout(200)
  })

  test('A3: Spark buddy f head is never flat-clipped at the top of its hop; all 8 characters stay unclipped', async ({
    page,
  }, testInfo) => {
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await pickCharacter(page, 'Spark buddy')
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForAlertSettled(page)

    // Play once and capture frames across the hop (buddy-idle starts at 900ms, peak hop at 40% of 2600ms = 1940ms)
    await page.getByRole('button', { name: 'Play once', exact: true }).click()
    const stage = await getAlertStage(page)

    let maxTopAboveMedia = 0
    let checkedPeak = false
    await page.waitForTimeout(1200)
    for (let t = 1200; t <= 2600; t += 140) {
      if (t > 1200) await page.waitForTimeout(140)
      await pauseStageAnimations(page)
      const boxes = (await readAlertBoxes(page))!
      const shot = await stage.screenshot()
      await resumeStageAnimations(page)
      const img = decodePng(shot)
      const mediaBox = boxes.media!
      const svgBox = boxes.svg!
      const bodyBox = boxes.bodyG!
      // The expanded <svg> box must contain the hopping body so WebKit cannot clip it at the SVG viewport.
      expect(
        bodyBox.top,
        `${engine} t=${t}ms body stays inside expanded SVG top`,
      ).toBeGreaterThanOrEqual(svgBox.top - 1)
      if (bodyBox.top < mediaBox.top - 2) {
        checkedPeak = true
        saveShot(`${engine}-A3-buddy-hop-${t}`, shot)
        // Check pixels in the region ABOVE mediaBox.top down to bodyBox.top:
        // If unclipped, there MUST be dark outline pixels from the rounded top of the 'f' above mediaBox.top!
        const sx = img.w / boxes.stage.width
        const sy = img.h / boxes.stage.height
        const x0 = Math.max(0, Math.floor((bodyBox.left - boxes.stage.left) * sx))
        const x1 = Math.min(img.w - 1, Math.ceil((bodyBox.right - boxes.stage.left) * sx))
        const yTop = Math.max(0, Math.floor((bodyBox.top - boxes.stage.top - 2) * sy))
        const yMediaTop = Math.max(0, Math.floor((mediaBox.top - boxes.stage.top) * sy))
        let darkAboveMediaTop = 0
        for (let y = yTop; y < yMediaTop; y++) {
          for (let x = x0; x <= x1; x++) {
            const [r, g, b] = rgbAt(img, x, y)
            if (isDarkPx(r, g, b, 120)) darkAboveMediaTop++
          }
        }
        maxTopAboveMedia = Math.max(maxTopAboveMedia, darkAboveMediaTop)
      }
    }
    expect(checkedPeak, `${engine} should observe Spark buddy hopping above media box top`).toBe(
      true,
    )
    expect(
      maxTopAboveMedia,
      `${engine} Spark buddy 'f' head was flat-clipped at media/SVG top (0 dark pixels rendered above mediaBox.top)`,
    ).toBeGreaterThan(10)
  })

  test('A3b: All 8 characters keep animated parts inside their SVG bounds through their loop, and Sparky peeks keeps its bottom clip', async ({
    page,
  }, testInfo) => {
    // Eight characters, each played and sampled twice: about 20 s of fixed waits alone, so the
    // default limit left WebKit no room (it timed out on CI and locally).
    test.setTimeout(90_000)
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    const allChars = [
      'Spark buddy',
      'Spark burst',
      'Spark glow',
      'Spark snap',
      'Sparky cheers',
      'Sparky reacts',
      'Sparky peeks',
      'Sparky presents',
    ]
    for (const name of allChars) {
      await pickCharacter(page, name)
      await page.getByRole('button', { name: 'Play once', exact: true }).click()
      await page.waitForTimeout(1600)
      for (const step of [0, 500]) {
        if (step > 0) await page.waitForTimeout(500)
        const check = await page.evaluate(() => {
          const sr = document.querySelector(
            '[aria-label$="alert preview"] .fc-design-host',
          )!.shadowRoot!
          const g = sr.querySelector<HTMLElement>('.fa-graphic')!
          const id = g.dataset.g ?? ''
          const svgs = Array.from(sr.querySelectorAll<SVGSVGElement>('.fa-media svg:not(.g-defs)'))
          const outOfSvg: string[] = []
          let visibleSvgCount = 0
          let visiblePartCount = 0
          for (const svg of svgs) {
            const srRect = svg.getBoundingClientRect()
            if (srRect.width <= 0 || srRect.height <= 0) continue
            visibleSvgCount++
            const parts = Array.from(
              svg.querySelectorAll<SVGGraphicsElement>('path, circle, ellipse, rect, line, use'),
            )
            for (const p of parts) {
              if (getComputedStyle(p).opacity === '0' || getComputedStyle(p).display === 'none')
                continue
              // Elements inside an SVG <clipPath> group (like d4's sweeping .sheen rect) are clipped to their parent group's path.
              if (p.classList.contains('sheen')) continue
              const r = p.getBoundingClientRect()
              if (r.width <= 0 || r.height <= 0) continue
              visiblePartCount++
              if (
                r.top < srRect.top - 2 ||
                r.left < srRect.left - 2 ||
                r.right > srRect.right + 2 ||
                r.bottom > srRect.bottom + 2
              ) {
                outOfSvg.push(`${p.tagName}.${p.className?.baseVal ?? ''}`)
              }
            }
          }
          const pkClip = sr.querySelector<HTMLElement>('.pk-clip')
          return {
            id,
            visibleSvgCount,
            visiblePartCount,
            outOfSvg,
            pkClip: pkClip ? getComputedStyle(pkClip).clipPath : null,
          }
        })
        expect(
          check.visibleSvgCount,
          `${engine} ${name} step=${step} must render a visible SVG`,
        ).toBeGreaterThan(0)
        expect(
          check.visiblePartCount,
          `${engine} ${name} step=${step} must render non-empty SVG parts`,
        ).toBeGreaterThan(0)
        expect(check.outOfSvg, `${engine} ${name} step=${step} elements overflow SVG box`).toEqual(
          [],
        )
        if (name === 'Sparky peeks') {
          expect(check.pkClip).toMatch(/inset\(-700px -700px 0px/)
        }
      }
    }
  })

  test('A4: Shadow (Soft/Hard/Glow) and Background plate (saved with plate + Remove plate) work on character alerts', async ({
    page,
  }, testInfo) => {
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await pickCharacter(page, 'Spark buddy')
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForAlertSettled(page)

    const stage = await getAlertStage(page)

    // Turn outline to 0 so shadow/glow pixels are unmistakable on white
    await setOutlinePx(page, 0)
    await page.waitForTimeout(300)

    const shadowGroup = page.getByRole('radiogroup', { name: 'Shadow' })

    // Shadow: Hard -> must paint dark hard-shadow pixels offset down-right
    await shadowGroup
      .locator('label')
      .filter({ hasText: /^Hard$/ })
      .click()
    await page.waitForTimeout(300)
    await pauseStageAnimations(page)
    const boxesHard = (await readAlertBoxes(page))!
    const shotHard = await stage.screenshot()
    await resumeStageAnimations(page)
    saveShot(`${engine}-A4-shadow-hard`, shotHard)
    const hardImg = decodePng(shotHard)
    const hardStats = countDarkInBox(hardImg, boxesHard.stage, boxesHard.title!, 8, 95)
    const hardSpread = countDarkInBox(hardImg, boxesHard.stage, boxesHard.title!, 14, 190)
    expect(
      hardStats.total,
      `${engine} Shadow=Hard must produce crisp dark shadow pixels`,
    ).toBeGreaterThan(100)

    // Shadow: Soft -> must produce blurred mid-grey halo (distinct from Hard's crisp dark shadow)
    await shadowGroup
      .locator('label')
      .filter({ hasText: /^Soft$/ })
      .click()
    await page.waitForTimeout(300)
    await pauseStageAnimations(page)
    const boxesSoft = (await readAlertBoxes(page))!
    const shotSoft = await stage.screenshot()
    await resumeStageAnimations(page)
    saveShot(`${engine}-A4-shadow-soft`, shotSoft)
    const softStats = countDarkInBox(decodePng(shotSoft), boxesSoft.stage, boxesSoft.title!, 14, 95)
    const softAll = countDarkInBox(decodePng(shotSoft), boxesSoft.stage, boxesSoft.title!, 14, 190)
    expect(softAll.total, `${engine} Shadow=Soft must produce shadow pixels`).toBeGreaterThan(50)
    expect(
      softStats.midGrey,
      `${engine} Shadow=Soft must have wider blurred mid-grey halo than Hard`,
    ).toBeGreaterThan(hardSpread.midGrey)
    expect(
      softStats.total,
      `${engine} Shadow=Soft must have fewer near-black pixels than Hard`,
    ).toBeLessThan(hardStats.total * 0.5)

    // Shadow: Glow -> must produce colored glow pixels (highlight #ffa424 around white letters)
    await shadowGroup
      .locator('label')
      .filter({ hasText: /^Glow$/ })
      .click()
    await page.waitForTimeout(300)
    await pauseStageAnimations(page)
    const boxesGlow = (await readAlertBoxes(page))!
    const shotGlow = await stage.screenshot()
    await resumeStageAnimations(page)
    saveShot(`${engine}-A4-shadow-glow`, shotGlow)
    const imgGlow = decodePng(shotGlow)
    const bodyWord = boxesGlow.chars.filter((c) => !c.hl && c.ch.trim().length > 0)
    const firstBody = bodyWord[0]!
    const lastBody = bodyWord[bodyWord.length - 1]!
    const bodyBox: Box = {
      left: firstBody.rect.left,
      top: Math.min(...bodyWord.map((c) => c.rect.top)),
      right: lastBody.rect.right,
      bottom: Math.max(...bodyWord.map((c) => c.rect.bottom)),
      width: lastBody.rect.right - firstBody.rect.left,
      height: 40,
    }
    const glowStats = countDarkInBox(imgGlow, boxesGlow.stage, bodyBox, 10)
    // On white letters with orange glow, there should be warm/orange glow pixels around "just followed!"
    expect(
      glowStats.orange,
      `${engine} Shadow=Glow must draw orange glow around white text`,
    ).toBeGreaterThan(20)

    // Start from an alert saved with a plate, verify dark plate across .fa-text, then Remove plate + Undo
    await page.getByRole('button', { name: 'Discard', exact: true }).click()
    await demo(
      page,
      `async (d) => {
        const hdrs = { Authorization: 'Bearer demo-session', 'content-type': 'application/json' }
        const r = await d.fetch(d.base + '/api/v1/designs/builtin.spark-buddy/duplicate', { method: 'POST', headers: hdrs, body: '{}' })
        const copy = await r.json()
        const look = copy.content.events.follow.variations[0].look
        look.plate = true
        look.outline = 0
        look.shadow = 'none'
        await d.fetch(d.base + '/api/v1/designs/' + copy.id, { method: 'PUT', headers: hdrs, body: JSON.stringify(copy) })
        location.hash = '#/designer/' + copy.id
      }`,
    )
    await expect(page.getByRole('button', { name: 'Remove plate' })).toBeVisible()
    await waitForAlertSettled(page)
    await pauseStageAnimations(page)
    const boxesPlate = (await readAlertBoxes(page))!
    const shotPlate = await stage.screenshot()
    await resumeStageAnimations(page)
    saveShot(`${engine}-A4-plate-on`, shotPlate)
    const imgPlate = decodePng(shotPlate)
    const plateStats = countDarkInBox(imgPlate, boxesPlate.stage, boxesPlate.text!, 0, 40)
    const expectedArea = boxesPlate.text!.width * boxesPlate.text!.height
    expect(
      plateStats.total,
      `${engine} saved plate ON must paint dark plate across .fa-text box`,
    ).toBeGreaterThan(expectedArea * 0.45)

    await page.getByRole('button', { name: 'Remove plate' }).click()
    await expect(page.getByRole('button', { name: 'Remove plate' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(page.getByRole('button', { name: 'Remove plate' })).toBeVisible()
  })

  test('A5: Normal alerts use .fa-ol 4-sided outline, preview enforces >=1 screen px radius, updates on resize/framing, and slider steps stay distinct', async ({
    page,
  }, testInfo) => {
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForAlertSettled(page)

    // Switch to normal (non-character) alert via Event icon and wait for the 120ms queued replay + 760ms text delay to land
    await page
      .getByRole('radiogroup', { name: 'Image source' })
      .getByRole('radio', { name: /^Event icon$/ })
      .click()
    await page.waitForTimeout(1100)
    await waitForAlertSettled(page)

    const readScaleAndRadius = () =>
      page.evaluate(() => {
        const host = document.querySelector<HTMLElement>(
          '[aria-label$="alert preview"] .fc-design-host',
        )!
        const sr = host.shadowRoot!
        const card = sr.querySelector<HTMLElement>('.fa')!
        const stg = sr.querySelector<HTMLElement>('.fa-stage')!
        const olEl = sr.querySelector<HTMLElement>('.fa-title-ol')
        const hostScale = parseFloat(host.style.getPropertyValue('--fc-preview-scale') || '0')
        const stageScale = parseFloat(stg.style.getPropertyValue('--fa-stage-scale') || '0')
        let rPx = 0
        if (olEl) {
          const ts = getComputedStyle(olEl).textShadow
          const m = ts.match(/rgba?\([^)]+\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px/)
          if (m) rPx = Math.hypot(parseFloat(m[1]!), parseFloat(m[2]!))
        }
        return {
          olCopy: card.dataset.olCopy ?? null,
          hasFaOl: !!sr.querySelector('.fa-ol'),
          hostScale,
          stageScale,
          totalScale: hostScale * stageScale,
          rPx,
          screenRPx: rPx * hostScale * stageScale,
        }
      })

    // Choose Shadow None so A5 measures OUTLINE only.
    await pickShadow(page, 'None')

    // Default 3px normal alert: .fa-ol copy active, radius near 1 screen px, 4-sided outline on white
    const m3 = await readScaleAndRadius()
    expect(m3.olCopy).toBe('1')
    expect(m3.hasFaOl).toBe(true)
    expect(m3.hostScale).toBeGreaterThan(0)
    expect(m3.screenRPx, `${engine} 3px preview screen radius`).toBeGreaterThanOrEqual(0.7)

    const stage = await getAlertStage(page)
    await pauseStageAnimations(page)
    const boxes3 = (await readAlertBoxes(page))!
    const img3 = decodePng(await stage.screenshot())
    await resumeStageAnimations(page)
    for (const ch of boxes3.chars.filter((c) => c.ch.trim().length > 0)) {
      const s = countDarkInBox(img3, boxes3.stage, ch.rect, 4)
      expect(s.left, `${engine} normal '${ch.ch}' left`).toBeGreaterThan(2)
      expect(s.right, `${engine} normal '${ch.ch}' right`).toBeGreaterThan(2)
      expect(s.top, `${engine} normal '${ch.ch}' top`).toBeGreaterThan(2)
      expect(s.bottom, `${engine} normal '${ch.ch}' bottom`).toBeGreaterThan(2)
    }

    // Slider steps 0, 1, 3, 8 must have strictly increasing radius and dark pixel counts.
    // Moving outline to 0 with Shadow None enables readable shadow, so pick Shadow None last.
    await setOutlinePx(page, 0)
    await pickShadow(page, 'None')
    await page.waitForTimeout(250)
    const m0 = await readScaleAndRadius()
    expect(m0.hasFaOl).toBe(false)
    await pauseStageAnimations(page)
    const boxes0 = (await readAlertBoxes(page))!
    const shot0 = await stage.screenshot()
    await resumeStageAnimations(page)
    const d0 = countDarkInBox(decodePng(shot0), boxes0.stage, boxes0.title!, 8, 120).total
    expect(d0).toBe(0)

    await setOutlinePx(page, 1)
    await page.waitForTimeout(250)
    const m1 = await readScaleAndRadius()
    expect(m1.screenRPx).toBeGreaterThanOrEqual(0.7)
    await pauseStageAnimations(page)
    const boxes1 = (await readAlertBoxes(page))!
    const shot1 = await stage.screenshot()
    await resumeStageAnimations(page)
    const d1 = countDarkInBox(decodePng(shot1), boxes1.stage, boxes1.title!, 8).total

    await setOutlinePx(page, 3)
    await page.waitForTimeout(250)
    await pauseStageAnimations(page)
    const boxes3b = (await readAlertBoxes(page))!
    const shot3b = await stage.screenshot()
    await resumeStageAnimations(page)
    const d3 = countDarkInBox(decodePng(shot3b), boxes3b.stage, boxes3b.title!, 8).total

    await setOutlinePx(page, 8)
    await page.waitForTimeout(250)
    const m8 = await readScaleAndRadius()
    await pauseStageAnimations(page)
    const boxes8 = (await readAlertBoxes(page))!
    const shot8 = await stage.screenshot()
    await resumeStageAnimations(page)
    const d8 = countDarkInBox(decodePng(shot8), boxes8.stage, boxes8.title!, 8).total

    expect(m3.rPx).toBeGreaterThan(m1.rPx)
    expect(m8.rPx).toBeGreaterThan(m3.rPx)
    // A line already wider than one screen pixel is shown at its real width, as on stream.
    expect(m8.rPx).toBeCloseTo(4, 1)
    expect(d1).toBeGreaterThan(100)
    expect(d3).toBeGreaterThan(d1)
    expect(d8).toBeGreaterThan(d3)

    // Framing change (Zoomed -> Fit -> Real size) updates --fc-preview-scale
    const scaleZoom = (await readScaleAndRadius()).hostScale
    await page.getByRole('button', { name: 'More backdrops' }).click()
    await page.getByRole('button', { name: 'Fit', exact: true }).click()
    await page.waitForTimeout(200)
    const scaleFit = (await readScaleAndRadius()).hostScale
    expect(scaleFit).not.toBeCloseTo(scaleZoom, 2)

    await page.getByRole('button', { name: 'Real size (as on stream)', exact: true }).click()
    await page.waitForTimeout(200)
    const scaleScene = (await readScaleAndRadius()).hostScale
    expect(scaleScene).not.toBeCloseTo(scaleFit, 2)
    expect((await readScaleAndRadius()).screenRPx).toBeGreaterThanOrEqual(0.7)

    // Viewport resize updates --fc-preview-scale
    await page.setViewportSize({ width: 1024, height: 720 })
    await page.waitForTimeout(250)
    const scaleResized = (await readScaleAndRadius()).hostScale
    expect(scaleResized).not.toBeCloseTo(scaleScene, 2)
    expect((await readScaleAndRadius()).screenRPx).toBeGreaterThanOrEqual(0.7)
  })

  test('G1+G2(b): .ch/.ch-ol have overflow room without shifting geometry/wrapping/caret/custom-packs, and 1x preview floor is >= 1.25 screen px', async ({
    page,
  }, testInfo) => {
    const engine = testInfo.project.name
    await open(page, 'alerts/follow')
    await page.getByRole('button', { name: 'Backdrop white' }).click()
    await waitForAlertSettled(page)

    // G2(b): at 1440x900 Zoomed, outline=3px must lift radius to ~1.3 screen px (>= 1.25)
    const r3 = await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>(
        '[aria-label$="alert preview"] .fc-design-host',
      )!
      const sr = host.shadowRoot!
      const stg = sr.querySelector<HTMLElement>('.fa-stage')!
      const olEl = sr.querySelector<HTMLElement>('.fa-title-ol')!
      const hostScale = parseFloat(host.style.getPropertyValue('--fc-preview-scale') || '1')
      const stageScale = parseFloat(stg.style.getPropertyValue('--fa-stage-scale') || '1')
      const ts = getComputedStyle(olEl).textShadow
      const m = ts.match(/rgba?\([^)]+\)\s+(-?[\d.]+)px\s+(-?[\d.]+)px/)
      const rPx = m ? Math.hypot(parseFloat(m[1]!), parseFloat(m[2]!)) : 0
      return { rPx, screenRPx: rPx * hostScale * stageScale }
    })
    expect(
      r3.screenRPx,
      `${engine} 3px preview screen radius must be >= 1.25px`,
    ).toBeGreaterThanOrEqual(1.25)

    // G1: .ch, .ch-ol, and non-custom .fa-body have symmetric padding + negative margin room,
    // and zero layout/glyph/wrapping shift compared to 0 padding.
    const geom = await page.evaluate(() => {
      const host = document.querySelector<HTMLElement>(
        '[aria-label$="alert preview"] .fc-design-host',
      )!
      const sr = host.shadowRoot!
      const stg = sr.querySelector<HTMLElement>('.fa-stage')!
      const title = sr.querySelector<HTMLElement>('.fa-title')!
      const body = sr.querySelector<HTMLElement>('.fa-body')!
      const ch0 = sr.querySelector<HTMLElement>('.fa-title .ch')!
      const ol0 = sr.querySelector<HTMLElement>('.fa-title-ol .ch-ol')!
      const csCh = getComputedStyle(ch0)
      const csOl = getComputedStyle(ol0)
      const csBody = getComputedStyle(body)

      const measureGlyphs = () => {
        const tRect = title.getBoundingClientRect()
        const bRect = body.getBoundingClientRect()
        const glyphs = Array.from(title.querySelectorAll<HTMLElement>('.ch')).map((c) => {
          const r = document.createRange()
          r.selectNodeContents(c)
          const gr = r.getBoundingClientRect()
          return { left: gr.left, top: gr.top, width: gr.width, height: gr.height }
        })
        return {
          title: { left: tRect.left, top: tRect.top, width: tRect.width, height: tRect.height },
          bodyTop: bRect.top + parseFloat(csBody.paddingTop),
          glyphs,
        }
      }

      const resetStyle = document.createElement('style')
      resetStyle.textContent =
        '.ch,.ch-ol{padding:0!important;margin:0!important}.fa-body,.fa-body-ol{padding:0!important;margin:8px 0 0!important}'
      const wasLow = stg.classList.contains('low')
      stg.classList.add('low')
      let withPad: ReturnType<typeof measureGlyphs>
      let noPad: ReturnType<typeof measureGlyphs>
      try {
        withPad = measureGlyphs()
        sr.appendChild(resetStyle)
        noPad = measureGlyphs()
      } finally {
        resetStyle.remove()
        if (!wasLow) stg.classList.remove('low')
      }

      return {
        chPad: {
          pt: parseFloat(csCh.paddingTop),
          pb: parseFloat(csCh.paddingBottom),
          pl: parseFloat(csCh.paddingLeft),
          pr: parseFloat(csCh.paddingRight),
          mt: parseFloat(csCh.marginTop),
          mb: parseFloat(csCh.marginBottom),
          ml: parseFloat(csCh.marginLeft),
          mr: parseFloat(csCh.marginRight),
        },
        olPad: {
          pt: parseFloat(csOl.paddingTop),
          mt: parseFloat(csOl.marginTop),
        },
        bodyPad: {
          pt: parseFloat(csBody.paddingTop),
          pl: parseFloat(csBody.paddingLeft),
          ml: parseFloat(csBody.marginLeft),
        },
        withPad,
        noPad,
      }
    })

    expect(geom.chPad.pt, `${engine} .ch paddingTop`).toBeGreaterThanOrEqual(15)
    expect(geom.chPad.pb).toBeCloseTo(geom.chPad.pt, 1)
    expect(geom.chPad.pl).toBeGreaterThanOrEqual(15)
    expect(geom.chPad.pr).toBeCloseTo(geom.chPad.pl, 1)
    expect(geom.chPad.mt).toBeCloseTo(-geom.chPad.pt, 1)
    expect(geom.chPad.mb).toBeCloseTo(-geom.chPad.pb, 1)
    expect(geom.chPad.ml).toBeCloseTo(-geom.chPad.pl, 1)
    expect(geom.chPad.mr).toBeCloseTo(-geom.chPad.pr, 1)
    expect(geom.olPad.pt).toBeCloseTo(geom.chPad.pt, 1)
    expect(geom.olPad.mt).toBeCloseTo(-geom.olPad.pt, 1)
    expect(geom.bodyPad.pt).toBeGreaterThanOrEqual(8)
    expect(geom.bodyPad.ml).toBeCloseTo(-geom.bodyPad.pl, 1)

    // Title & per-glyph layout must not shift by even 1px
    expect(Math.abs(geom.withPad.title.left - geom.noPad.title.left)).toBeLessThan(0.5)
    expect(Math.abs(geom.withPad.title.top - geom.noPad.title.top)).toBeLessThan(0.5)
    expect(Math.abs(geom.withPad.title.width - geom.noPad.title.width)).toBeLessThan(0.5)
    expect(Math.abs(geom.withPad.title.height - geom.noPad.title.height)).toBeLessThan(0.5)
    for (let i = 0; i < geom.withPad.glyphs.length; i++) {
      const a = geom.withPad.glyphs[i]!
      const b = geom.noPad.glyphs[i]!
      expect(Math.abs(a.left - b.left), `${engine} glyph ${i} left`).toBeLessThan(0.5)
      expect(Math.abs(a.top - b.top), `${engine} glyph ${i} top`).toBeLessThan(0.5)
    }

    // Character alert (.fa[data-g]): symmetric .ch/.ch-ol room & zero layout shift
    await pickCharacter(page, 'Sparky cheers')
    await waitForAlertSettled(page)
    const charCheck = await page.evaluate(() => {
      const sr = document.querySelector(
        '[aria-label$="alert preview"] .fc-design-host',
      )!.shadowRoot!
      const stg = sr.querySelector<HTMLElement>('.fa-stage')!
      const title = sr.querySelector<HTMLElement>('.fa-title')!
      const ch0 = sr.querySelector<HTMLElement>('.fa-title .ch')!
      const ol0 = sr.querySelector<HTMLElement>('.fa-title-ol .ch-ol')!
      const csCh = getComputedStyle(ch0)
      const csOl = getComputedStyle(ol0)
      const measure = () =>
        Array.from(title.querySelectorAll<HTMLElement>('.ch')).map((c) => {
          const r = document.createRange()
          r.selectNodeContents(c)
          const gr = r.getBoundingClientRect()
          return { left: gr.left, top: gr.top }
        })
      const st = document.createElement('style')
      st.textContent = '.ch,.ch-ol{padding:0!important;margin:0!important}'
      const wasLow = stg.classList.contains('low')
      stg.classList.add('low')
      let withPad: ReturnType<typeof measure>
      let noPad: ReturnType<typeof measure>
      try {
        withPad = measure()
        sr.appendChild(st)
        noPad = measure()
      } finally {
        st.remove()
        if (!wasLow) stg.classList.remove('low')
      }
      return {
        chPt: parseFloat(csCh.paddingTop),
        olPt: parseFloat(csOl.paddingTop),
        withPad,
        noPad,
      }
    })
    expect(charCheck.chPt, `${engine} char .ch paddingTop`).toBeGreaterThanOrEqual(15)
    expect(charCheck.olPt).toBeCloseTo(charCheck.chPt, 1)
    for (let i = 0; i < charCheck.withPad.length; i++) {
      expect(Math.abs(charCheck.withPad[i]!.left - charCheck.noPad[i]!.left)).toBeLessThan(0.5)
      expect(Math.abs(charCheck.withPad[i]!.top - charCheck.noPad[i]!.top)).toBeLessThan(0.5)
    }

    // Long name wrap on Narrow width, script italic tail room, and type caret position
    await page.getByRole('tab', { name: 'Text' }).click()
    await page
      .getByRole('radiogroup', { name: 'Text width' })
      .locator('label')
      .filter({ hasText: /^Narrow$/ })
      .click()
    await toggleLongName(page)
    await expect
      .poll(() =>
        page.evaluate(() => {
          const sr = document.querySelector(
            '[aria-label$="alert preview"] .fc-design-host',
          )?.shadowRoot
          const tops = Array.from(sr?.querySelectorAll<HTMLElement>('.fa-title .ch') ?? []).map(
            (c) => {
              const rg = document.createRange()
              rg.selectNodeContents(c)
              return rg.getBoundingClientRect().top
            },
          )
          return tops.length > 0 ? Math.max(...tops) - Math.min(...tops) : 0
        }),
      )
      .toBeGreaterThan(12)
    const wrapCheck = await page.evaluate(() => {
      const sr = document.querySelector(
        '[aria-label$="alert preview"] .fc-design-host',
      )!.shadowRoot!
      const stg = sr.querySelector<HTMLElement>('.fa-stage')!
      const title = sr.querySelector<HTMLElement>('.fa-title')!
      const snap = () => {
        const r = title.getBoundingClientRect()
        const glyphs = Array.from(title.querySelectorAll<HTMLElement>('.ch')).map((c) => {
          const rg = document.createRange()
          rg.selectNodeContents(c)
          const gr = rg.getBoundingClientRect()
          return { left: gr.left, top: gr.top }
        })
        return { w: r.width, h: r.height, glyphs }
      }
      const st = document.createElement('style')
      st.textContent = '.ch,.ch-ol{padding:0!important;margin:0!important}'
      const wasLow = stg.classList.contains('low')
      stg.classList.add('low')
      let withPad: ReturnType<typeof snap>
      let noPad: ReturnType<typeof snap>
      try {
        withPad = snap()
        sr.appendChild(st)
        noPad = snap()
      } finally {
        st.remove()
        if (!wasLow) stg.classList.remove('low')
      }
      return { withPad, noPad }
    })
    const linesOf = (glyphs: readonly { top: number }[]) => {
      const bands: number[] = []
      return glyphs.map((g) => {
        let idx = bands.findIndex((t) => Math.abs(g.top - t) < 8)
        if (idx < 0) {
          idx = bands.length
          bands.push(g.top)
        }
        return idx
      })
    }
    expect(Math.abs(wrapCheck.withPad.w - wrapCheck.noPad.w)).toBeLessThan(0.5)
    expect(Math.abs(wrapCheck.withPad.h - wrapCheck.noPad.h)).toBeLessThan(0.5)
    expect(linesOf(wrapCheck.withPad.glyphs)).toEqual(linesOf(wrapCheck.noPad.glyphs))
    for (let i = 0; i < wrapCheck.withPad.glyphs.length; i++) {
      const a = wrapCheck.withPad.glyphs[i]!
      const b = wrapCheck.noPad.glyphs[i]!
      expect(Math.abs(a.left - b.left), `${engine} wrapped glyph ${i} left`).toBeLessThan(0.5)
      expect(Math.abs(a.top - b.top), `${engine} wrapped glyph ${i} top`).toBeLessThan(0.5)
    }

    // Restore Normal width & default name, then check script italic tail room
    await toggleLongName(page)
    await page
      .getByRole('radiogroup', { name: 'Text width' })
      .locator('label')
      .filter({ hasText: /^Normal$/ })
      .click()
    const headline = page.getByRole('textbox', { name: 'Headline' })
    await headline.fill('{name} j f g y Q!')
    await page.getByTestId('font-styles').getByRole('button', { name: 'Script' }).click()
    await page
      .getByTestId('font-tiles')
      .getByRole('button', { name: /Lobster/ })
      .click()
    const italicBtn = page.getByRole('switch', { name: 'Italic' })
    if ((await italicBtn.getAttribute('aria-checked')) !== 'true') await italicBtn.click()
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(250)
    const tailRoom = await page.evaluate(() => {
      const sr = document.querySelector(
        '[aria-label$="alert preview"] .fc-design-host',
      )!.shadowRoot!
      const stg = sr.querySelector<HTMLElement>('.fa-stage')!
      const stageScale = stg.getBoundingClientRect().width / 800 || 1
      return Array.from(sr.querySelectorAll<HTMLElement>('.fa-title .ch')).map((c) => {
        const cb = c.getBoundingClientRect()
        const rg = document.createRange()
        rg.selectNodeContents(c)
        const gb = rg.getBoundingClientRect()
        return {
          ch: c.textContent ?? '',
          topRoom: (gb.top - cb.top) / stageScale,
          bottomRoom: (cb.bottom - gb.bottom) / stageScale,
          leftRoom: (gb.left - cb.left) / stageScale,
          rightRoom: (cb.right - gb.right) / stageScale,
        }
      })
    })
    expect(tailRoom.length).toBeGreaterThan(5)
    for (const r of tailRoom) {
      expect(r.topRoom, `${engine} '${r.ch}' topRoom`).toBeGreaterThanOrEqual(12)
      expect(r.bottomRoom, `${engine} '${r.ch}' bottomRoom`).toBeGreaterThanOrEqual(12)
      expect(r.leftRoom, `${engine} '${r.ch}' leftRoom`).toBeGreaterThanOrEqual(12)
      expect(r.rightRoom, `${engine} '${r.ch}' rightRoom`).toBeGreaterThanOrEqual(12)
    }

    // Typewriter caret position must not shift
    await page.getByLabel('Text effect').selectOption('type')
    const caretCheck = await page.evaluate(async () => {
      const deadline = Date.now() + 2000
      while (Date.now() < deadline) {
        const sr = document.querySelector(
          '[aria-label$="alert preview"] .fc-design-host',
        )?.shadowRoot
        const caret = sr?.querySelector<HTMLElement>('.fa-caret')
        if (sr && caret && getComputedStyle(caret).display !== 'none') {
          const r1 = caret.getBoundingClientRect()
          const st = document.createElement('style')
          st.textContent = '.ch,.ch-ol{padding:0!important;margin:0!important}'
          sr.appendChild(st)
          const r2 = caret.getBoundingClientRect()
          st.remove()
          return { dx: Math.abs(r1.left - r2.left), dy: Math.abs(r1.top - r2.top) }
        }
        await new Promise((r) => setTimeout(r, 40))
      }
      return null
    })
    expect(caretCheck, `${engine} .fa-caret should be visible during type`).not.toBeNull()
    expect(caretCheck!.dx).toBeLessThan(0.5)
    expect(caretCheck!.dy).toBeLessThan(0.5)
  })
})
