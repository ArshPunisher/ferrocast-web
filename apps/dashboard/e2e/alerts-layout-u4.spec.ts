import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { noMotion, open, settled } from './helpers'

async function verifyEditorViewport(page: Page, width: number, height: number) {
  await expect
    .poll(
      () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
      `no horizontal overflow at ${width}x${height}`,
    )
    .toBeLessThanOrEqual(0)
  await expect
    .poll(
      () => page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight),
      `no page vertical scroll at ${width}x${height}`,
    )
    .toBeLessThanOrEqual(0)

  const timeline = page
    .locator('[aria-label="Live preview"]')
    .getByText('Timeline and text effects')
  await expect(timeline).toBeVisible()
  const entrance = page.getByLabel('Entrance', { exact: true })
  const exitSelect = page.getByLabel('Exit', { exact: true })
  await expect(entrance).toBeVisible()
  await expect(exitSelect).toBeVisible()

  await expect
    .poll(async () => {
      const exitBox = await exitSelect.boundingBox()
      return exitBox ? exitBox.y + exitBox.height : Number.POSITIVE_INFINITY
    }, `bottom timeline controls pushed below ${height}px viewport`)
    .toBeLessThanOrEqual(height)

  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const sec = document.querySelector(
            'section[aria-label="Live preview"]',
          ) as HTMLElement | null
          return sec ? sec.scrollHeight - sec.clientHeight : Number.POSITIVE_INFINITY
        }),
      `live preview overflowed vertically at ${width}x${height}`,
    )
    .toBeLessThanOrEqual(2)
}

test.describe('Alert editor toolbar and layout (U4)', () => {
  test('Rule pill is vertically centered and preview chips/Replay/Mute use themed light surface with border and no overlap', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'alerts/sub')
    await expect(page.getByTestId('alert-editor')).toBeVisible()

    await expect
      .poll(() =>
        page.evaluate(() => {
          const header = document.querySelector('[data-testid="alert-editor"] header')
          const sw = header?.querySelector('[role="switch"]') as HTMLElement | null
          const label = Array.from(header?.querySelectorAll('label') ?? []).find(
            (l) => l.textContent?.trim() === 'Rule',
          )
          const pill = label?.closest('.rounded-full') as HTMLElement | null
          if (!header || !sw || !label || !pill) return { ready: false }
          const hR = header.getBoundingClientRect()
          const pR = pill.getBoundingClientRect()
          const lR = label.getBoundingClientRect()
          const sR = sw.getBoundingClientRect()
          const labelVsSwitchDiff = Math.abs(lR.top + lR.height / 2 - (sR.top + sR.height / 2))
          const pillVsHeaderDiff = Math.abs(pR.top + pR.height / 2 - (hR.top + hR.height / 2))
          const switchMarginTop = parseFloat(getComputedStyle(sw).marginTop)
          return {
            ready: true,
            labelVsSwitchDiffOk: labelVsSwitchDiff <= 2,
            pillVsHeaderDiffOk: pillVsHeaderDiff <= 3,
            switchMarginTopOk: switchMarginTop === 0,
            labelVsSwitchDiff,
            pillVsHeaderDiff,
            switchMarginTop,
          }
        }),
      )
      .toMatchObject({
        ready: true,
        labelVsSwitchDiffOk: true,
        pillVsHeaderDiffOk: true,
        switchMarginTopOk: true,
      })

    await expect
      .poll(() =>
        page.evaluate(() => {
          const replay = Array.from(document.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === 'Replay',
          )
          const group = document.querySelector('[role="group"][aria-label="Preview"]')
          if (!replay || !group) return { ready: false }
          const rCs = getComputedStyle(replay)
          const gCs = getComputedStyle(group)
          const replayBg = rCs.backgroundColor
          const replayColor = rCs.color
          const replayBorderWidth = parseFloat(rCs.borderTopWidth)
          const groupBg = gCs.backgroundColor
          const groupBorderWidth = parseFloat(gCs.borderTopWidth)
          return {
            ready: true,
            replayBgOk: replayBg !== 'rgba(0, 0, 0, 0.6)',
            groupBgOk: groupBg !== 'rgba(0, 0, 0, 0.6)',
            replayColorOk: replayColor !== 'rgb(255, 255, 255)',
            replayBorderOk: replayBorderWidth >= 1,
            groupBorderOk: groupBorderWidth >= 1,
            replayBg,
            groupBg,
            replayColor,
            replayBorderWidth,
            groupBorderWidth,
          }
        }),
      )
      .toMatchObject({
        ready: true,
        replayBgOk: true,
        groupBgOk: true,
        replayColorOk: true,
        replayBorderOk: true,
        groupBorderOk: true,
      })
  })

  for (const [width, height] of [
    [1440, 900],
    [1280, 800],
    [1024, 768],
  ] as const) {
    test(`timeline and controls stay reachable without page scroll at ${width}x${height} with dock at min and max`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height })
      await open(page, 'alerts/sub')
      await expect(page.getByTestId('alert-editor')).toBeVisible()

      const left = page.getByRole('separator', { name: 'Resize the alert rules dock' })
      const right = page.getByRole('separator', { name: 'Resize the properties dock' })

      // 1. Both docks at MIN (widest preview stage).
      await left.focus()
      await page.keyboard.press('Home')
      await right.focus()
      await page.keyboard.press('Home')
      await verifyEditorViewport(page, width, height)

      // 2. Both docks at MAX (narrowest preview stage, as in img15/img17).
      await left.focus()
      await page.keyboard.press('End')
      await right.focus()
      await page.keyboard.press('End')
      await verifyEditorViewport(page, width, height)

      // Verify Preview chips, Replay and Mute fit cleanly inside stage bounds without overlapping.
      await expect
        .poll(
          () =>
            page.evaluate(() => {
              const stage = document
                .querySelector('[aria-label="Alert preview"]')
                ?.getBoundingClientRect()
              const g = document
                .querySelector('[role="group"][aria-label="Preview"]')
                ?.getBoundingClientRect()
              const r = Array.from(document.querySelectorAll('button'))
                .find((b) => b.textContent?.trim() === 'Replay')
                ?.getBoundingClientRect()
              const m = Array.from(document.querySelectorAll('button'))
                .find(
                  (b) => b.textContent?.trim() === 'Mute' || b.textContent?.trim() === 'Sound off',
                )
                ?.getBoundingClientRect()
              if (!stage || !g || !r || !m) return true
              for (const rect of [g, r, m]) {
                if (rect.left < stage.left - 1 || rect.right > stage.right + 1) return true
              }
              const hit = (a: DOMRect, b: DOMRect) =>
                a.right > b.left + 1 &&
                b.right > a.left + 1 &&
                a.bottom > b.top + 1 &&
                b.bottom > a.top + 1
              return hit(g, r) || hit(g, m) || hit(r, m)
            }),
          `preview controls overlap or clip at max dock (${width}x${height})`,
        )
        .toBe(false)
    })
  }

  test('works at 375 px with zero sideways scroll, preserves desktop dock widths, and passes light/dark axe checks', async ({
    page,
  }) => {
    await page.addInitScript(() => {
      localStorage.setItem('fc-alerts-dock-left', '340')
      localStorage.setItem('fc-alerts-dock-right', '480')
    })
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'alerts/sub')
    await expect(page.getByTestId('alert-editor')).toBeVisible()
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await noMotion(page)
    await settled(page)
    const lightAxe = await new AxeBuilder({ page })
      .include('[data-testid="alert-editor"]')
      .analyze()
    expect(lightAxe.violations).toEqual([])

    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'slate'))
    await settled(page)
    const darkAxe = await new AxeBuilder({ page }).include('[data-testid="alert-editor"]').analyze()
    expect(darkAxe.violations).toEqual([])

    await page.setViewportSize({ width: 375, height: 812 })
    await settled(page)
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true)
    const docks = await page.evaluate(() => ({
      left: localStorage.getItem('fc-alerts-dock-left'),
      right: localStorage.getItem('fc-alerts-dock-right'),
    }))
    expect(docks).toEqual({ left: '340', right: '480' })
  })

  test('keeps preview touch targets >= 32px, places toolbar above stage at 375px, and themes silent No sound chip at Replay height', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/sub')
    await expect(page.getByTestId('alert-editor')).toBeVisible()

    // Below md/lg at 375 px, the preview toolbar sits above the AlertStage so it never covers it.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const stage = document
            .querySelector('[aria-label="Alert preview"]')
            ?.getBoundingClientRect()
          const group = document
            .querySelector('[role="group"][aria-label="Preview"]')
            ?.getBoundingClientRect()
          const replay = Array.from(document.querySelectorAll('button'))
            .find((b) => b.textContent?.trim() === 'Replay')
            ?.getBoundingClientRect()
          if (!stage || !group || !replay) return { ready: false }
          return {
            ready: true,
            groupAboveStage: group.bottom <= stage.top + 1,
            replayAboveStage: replay.bottom <= stage.top + 1,
            stageTop: stage.top,
            groupBottom: group.bottom,
            replayBottom: replay.bottom,
          }
        }),
      )
      .toMatchObject({ ready: true, groupAboveStage: true, replayAboveStage: true })

    // Touch targets inside the preview toolbar must be at least 32px on phones too.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const chips = Array.from(document.querySelectorAll('[data-platform-test]'))
          const boxes = chips.map((el) => {
            const r = el.getBoundingClientRect()
            return { width: r.width, height: r.height }
          })
          return {
            countOk: boxes.length >= 3,
            badButtons: boxes.filter((b) => b.width < 32 || b.height < 32),
            count: boxes.length,
          }
        }),
      )
      .toMatchObject({ countOk: true, badButtons: [] })

    // Make the preview silent so the "No sound" chip renders alongside Replay.
    const soundSelect = page.getByLabel('Sound', { exact: true })
    await soundSelect.selectOption('')
    const ttsSummary = page.getByText('Read aloud (TTS)')
    if (await ttsSummary.isVisible()) {
      await ttsSummary.click()
      const ttsSwitch = page.getByRole('switch', { name: 'Read the message aloud' })
      if ((await ttsSwitch.getAttribute('aria-checked')) === 'true') {
        await ttsSwitch.click()
      }
    }

    const noSound = page.locator('section[aria-label="Live preview"]').getByText('No sound')
    await expect(noSound).toBeVisible()
    await expect
      .poll(() =>
        page.evaluate(() => {
          const replay = Array.from(document.querySelectorAll('button')).find(
            (b) => b.textContent?.trim() === 'Replay',
          )
          const chip = Array.from(
            document.querySelectorAll('section[aria-label="Live preview"] span'),
          ).find((s) => s.textContent?.trim() === 'No sound')
          if (!replay || !chip) return { ready: false }
          const rR = replay.getBoundingClientRect()
          const cR = chip.getBoundingClientRect()
          const cCs = getComputedStyle(chip)
          const replayH = rR.height
          const chipH = cR.height
          const chipBg = cCs.backgroundColor
          const chipBorder = parseFloat(cCs.borderTopWidth)
          return {
            ready: true,
            chipBgOk: chipBg !== 'rgba(0, 0, 0, 0.6)',
            chipBorderOk: chipBorder >= 1,
            heightMatchOk: Math.abs(chipH - replayH) <= 1,
            replayH,
            chipH,
            chipBg,
            chipBorder,
          }
        }),
      )
      .toMatchObject({ ready: true, chipBgOk: true, chipBorderOk: true, heightMatchOk: true })
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true)
  })
})
