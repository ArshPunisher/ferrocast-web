import { expect, test, type Page } from '@playwright/test'
import { demo, layoutSettled, open } from './helpers'

const who = (page: Page) => page.getByRole('radiogroup', { name: 'Character' })
const inspectorPane = (page: Page) => page.locator('#designer-pane')

async function setTheme(page: Page, theme: 'daylight' | 'slate') {
  await page.evaluate((t) => {
    localStorage.setItem('fc-theme', t)
    document.documentElement.setAttribute('data-theme', t)
  }, theme)
  await layoutSettled(page)
}

test.describe('Alerts Look panel (B1-B4)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('B1: Sparky-first 3-column character picker shows all tiles without inner scroll clipping and preserves keyboard + undo navigation', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const group = who(page)
    await expect(group).toBeVisible()
    await expect(page.locator('[data-character-scroll]')).toHaveCount(0)
    await expect.poll(() => group.locator('figure .fc-design-host').count()).toBe(8)

    // Sparky tiles come first (Sparky peeks, cheers, reacts, presents), then Spark tiles.
    // Grid grows naturally without an inner half-cut scroll box, leaving pane and window unscrolled.
    const openState = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>(
        '[role="radiogroup"][aria-label="Character"]',
      )!
      const pane = document.querySelector<HTMLElement>('#designer-pane')!
      const radios = Array.from(box.querySelectorAll<HTMLElement>('[role="radio"]'))
      const row1Lefts = new Set(
        radios.slice(0, 3).map((r) => Math.round(r.getBoundingClientRect().left)),
      )
      const row1Tops = new Set(
        radios.slice(0, 3).map((r) => Math.round(r.getBoundingClientRect().top)),
      )
      const br = box.getBoundingClientRect()
      const cs = getComputedStyle(box)
      return {
        overflowY: cs.overflowY,
        names: radios.map((r) => r.getAttribute('aria-label')),
        allFitInsideBox: radios.every((r) => {
          const rr = r.getBoundingClientRect()
          return rr.top >= br.top - 1 && rr.bottom <= br.bottom + 1
        }),
        paneScrollTop: pane.scrollTop,
        winScrollY: window.scrollY,
        row1Cols: row1Lefts.size,
        row1Rows: row1Tops.size,
      }
    })

    expect(openState.overflowY).toBe('visible')
    expect(openState.names).toEqual([
      'Sparky peeks',
      'Sparky cheers',
      'Sparky reacts',
      'Sparky presents',
      'Spark buddy',
      'Spark burst',
      'Spark glow',
      'Spark snap',
    ])
    expect(openState.allFitInsideBox).toBe(true)
    expect(openState.row1Cols).toBe(3)
    expect(openState.row1Rows).toBe(1)
    expect(openState.paneScrollTop).toBe(0)
    expect(openState.winScrollY).toBe(0)

    const tiles = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>(
        '[role="radiogroup"][aria-label="Character"]',
      )!
      const radios = Array.from(box.querySelectorAll<HTMLElement>('[role="radio"]'))
      return radios.map((r) => {
        const fig = r.querySelector('figure')!
        const sr = fig.querySelector('.fc-design-host')?.shadowRoot
        const title = sr?.querySelector<HTMLElement>('.fa-title')?.textContent?.trim() ?? ''
        const body = sr?.querySelector<HTMLElement>('.fa-body')?.textContent?.trim() ?? ''
        const graphic = sr?.querySelector<HTMLElement>('.fa-graphic')
        const gr = graphic?.getBoundingClientRect()
        const fr = fig.getBoundingClientRect()
        const labelEl = r.children[1] as HTMLElement
        return {
          name: r.getAttribute('aria-label'),
          title,
          body,
          hasGraphic: Boolean(graphic && gr && gr.width > 12 && gr.height > 12),
          centeredH:
            gr && fr.width > 0
              ? Math.abs((gr.left + gr.right) / 2 - (fr.left + fr.right) / 2)
              : 999,
          labelClipped: labelEl.scrollWidth > labelEl.clientWidth + 1,
        }
      })
    })

    for (const t of tiles) {
      expect(t.title, `${t.name} has no alert title`).toBe('')
      expect(t.body, `${t.name} has no alert body`).toBe('')
      expect(t.hasGraphic, `${t.name} shows character graphic`).toBe(true)
      expect(t.centeredH, `${t.name} centered horizontally`).toBeLessThan(8)
      expect(t.labelClipped, `${t.name} label not cut`).toBe(false)
    }

    // Keyboard radiogroup moves cleanly across Sparky tiles and undo returns to Sparky peeks.
    const pickedRadio = group.getByRole('radio', { checked: true })
    await pickedRadio.focus()
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(group.getByRole('radio', { name: 'Sparky reacts' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(group.getByRole('radio', { name: 'Sparky reacts' })).toBeFocused()

    const afterArrow = await page.evaluate(() => ({
      paneScrollTop: document.querySelector<HTMLElement>('#designer-pane')!.scrollTop,
      winScrollY: window.scrollY,
    }))
    expect(afterArrow.paneScrollTop).toBe(0)
    expect(afterArrow.winScrollY).toBe(0)

    await page.getByRole('button', { name: 'Undo' }).click()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(group.getByRole('radio', { name: 'Sparky peeks' })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    // Verify dark theme keeps panel and grid clean.
    await setTheme(page, 'slate')
    await expect(inspectorPane(page)).toBeVisible()
  })

  test('B2: Layout tiles are compact with same names and keyboard use', async ({ page }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const names = ['Image above', 'Image left', 'Image right', 'Text over', 'Text only', 'Custom']
    const heights = await Promise.all(
      names.map(async (name) => {
        const btn = page.getByRole('button', { name, exact: true })
        await expect(btn).toBeVisible()
        return (await btn.boundingBox())!.height
      }),
    )
    for (const h of heights) {
      expect(h).toBeLessThanOrEqual(54)
      expect(h).toBeGreaterThanOrEqual(36)
    }

    const leftBtn = page.getByRole('button', { name: 'Image left', exact: true })
    await leftBtn.focus()
    await page.keyboard.press('Enter')
    await expect(leftBtn).toHaveAttribute('aria-pressed', 'true')
  })

  test('B3: inspector Range sliders use custom cross-engine styling while mixer/golive stay untouched', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    for (const theme of ['daylight', 'slate'] as const) {
      await setTheme(page, theme)
      const outline = page.getByRole('slider', { name: 'Outline' })
      const outlineBox = page.getByRole('textbox', { name: 'Outline value' })
      await outline.scrollIntoViewIfNeeded()
      const styles = await outline.evaluate((el) => {
        const cs = getComputedStyle(el)
        return {
          classList: [...el.classList],
          appearance: cs.appearance || cs.webkitAppearance,
          fillVar: el.style.getPropertyValue('--fill'),
          bg: cs.backgroundColor,
        }
      })
      expect(styles.classList).toContain('fc-range')
      expect(styles.appearance).toBe('none')
      expect(styles.fillVar).toMatch(/^\d+(\.\d+)?%$/)
      expect(styles.bg).toMatch(/rgba?\(\s*0,\s*0,\s*0,\s*0\s*\)|transparent/)

      const boxMetrics = await outlineBox.evaluate((el) => {
        const cs = getComputedStyle(el)
        return {
          h: el.getBoundingClientRect().height,
          align: cs.textAlign,
          tabular: cs.fontVariantNumeric,
          borderIdle: cs.borderColor,
        }
      })
      expect(boxMetrics.h).toBe(32)
      expect(boxMetrics.align).toBe('right')
      expect(boxMetrics.tabular).toContain('tabular-nums')

      await outlineBox.focus()
      await expect
        .poll(() => outlineBox.evaluate((el) => getComputedStyle(el).borderColor))
        .not.toBe(boxMetrics.borderIdle)

      await outline.focus()
      const focusVisible = await outline.evaluate((el) => el.matches(':focus-visible'))
      expect(focusVisible).toBe(true)
    }

    // Typeable Range input: comma decimal, Enter commit, Undo, Escape, invalid revert, arrows, slider sync
    const outline = page.getByRole('slider', { name: 'Outline' })
    const outlineBox = page.getByRole('textbox', { name: 'Outline value' })
    const initialOutline = await outlineBox.inputValue()
    await outlineBox.click()
    await page.keyboard.type('2,5')
    await page.keyboard.press('Enter')
    await expect(outline).toHaveValue('2.5')
    await expect(outlineBox).toHaveValue('2.5')

    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(outlineBox).toHaveValue(initialOutline)

    await outlineBox.click()
    await page.keyboard.type('6')
    await page.keyboard.press('Escape')
    await expect(outlineBox).toHaveValue(initialOutline)

    await outlineBox.click()
    await page.keyboard.type('abc')
    await outlineBox.blur()
    await expect(outlineBox).toHaveValue(initialOutline)

    await outlineBox.focus()
    await page.keyboard.press('ArrowUp')
    await expect(outlineBox).toHaveValue('3.5')
    await page.keyboard.press('Shift+ArrowDown')
    await expect(outlineBox).toHaveValue('0')
    await outlineBox.blur()
    await expect(outline).toHaveValue('0')
  })

  test('B4: Shadow has visible label, duplicate Name and amount is removed, and Size hides on Text over', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const pane = inspectorPane(page)
    await expect(pane.getByText('Shadow', { exact: true })).toBeVisible()
    await expect(pane.getByRole('radiogroup', { name: 'Shadow' })).toBeVisible()

    await expect(pane.getByText('Name colour', { exact: true })).toBeVisible()
    await expect(pane.getByText('Name and amount', { exact: true })).toHaveCount(0)

    await expect(pane.getByRole('slider', { name: 'Size' })).toBeVisible()
    await page.getByRole('button', { name: 'Text over', exact: true }).click()
    await expect(pane.getByRole('slider', { name: 'Size' })).toHaveCount(0)
  })
})

test.describe('Alerts Look panel at 375px', () => {
  test.use({ viewport: { width: 375, height: 812 } })

  test('renders 3-column character picker, compact layout tiles, and sliders cleanly without horizontal overflow', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'Look' }).click()
    await layoutSettled(page)

    const group = who(page)
    await expect(group).toBeVisible()
    await expect.poll(() => group.locator('figure .fc-design-host').count()).toBe(8)

    const metrics = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>(
        '[role="radiogroup"][aria-label="Character"]',
      )!
      const radios = Array.from(box.querySelectorAll<HTMLElement>('[role="radio"]'))
      const row1Lefts = new Set(
        radios.slice(0, 3).map((r) => Math.round(r.getBoundingClientRect().left)),
      )
      const outlineBox = document.querySelector<HTMLInputElement>(
        'input[aria-label="Outline value"]',
      )
      return {
        noSideScroll: document.documentElement.scrollWidth <= window.innerWidth,
        cols: row1Lefts.size,
        outlineBoxH: outlineBox?.getBoundingClientRect().height ?? 0,
        labelsCut: radios.some((r) => {
          const l = r.children[1] as HTMLElement
          return l.scrollWidth > l.clientWidth + 1
        }),
      }
    })
    expect(metrics.noSideScroll).toBe(true)
    expect(metrics.cols).toBe(3)
    expect(metrics.outlineBoxH).toBe(40)
    expect(metrics.labelsCut).toBe(false)
  })
})

test.describe('Alerts Round 2 regressions (D1, D2, D4, D5)', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('D1: Timeline shows current built-in sounds, places TTS after sound, and omits None drag handles', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const timeline = page.getByRole('region', { name: 'Timeline' })
    // Default Sparky peeks Follow uses Wink sound and Entrance: None.
    await expect(timeline.locator('[title^="Wink "]')).toBeVisible()
    await expect(timeline.getByRole('slider', { name: 'Entrance length' })).toHaveCount(0)

    await page.getByRole('tab', { name: 'Sound' }).click()
    await page.getByRole('switch', { name: 'Read the message aloud' }).click()
    const tts = timeline.locator('[title="Reads the message"]')
    const sound = timeline.locator('[title^="Wink "]')
    await expect(tts).toBeVisible()
    const [sb, tb] = await Promise.all([sound.boundingBox(), tts.boundingBox()])
    expect(tb!.x).toBeGreaterThan(sb!.x + sb!.width - 1)
  })

  test('D2: hides plate controls when off, offers Remove plate when saved with plate (undo restores), and keeps Character reachable', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)
    const pane = inspectorPane(page)
    await expect(who(page)).toBeVisible()
    await expect(pane.getByRole('slider', { name: 'Outline' })).toHaveValue('3')

    // Background plate switch is removed; nothing about plates shows when look.plate is false.
    await expect(pane.getByRole('switch', { name: 'Background plate' })).toHaveCount(0)
    await expect(pane.getByText('Plate', { exact: true })).toHaveCount(0)
    await expect(pane.getByRole('button', { name: 'Remove plate' })).toHaveCount(0)
    await expect(pane.getByText('Accent', { exact: true })).toHaveCount(0)

    // Sparky peeks ships with outline 3 (Outline colour shown); setting Outline to 0 hides it.
    await expect(pane.getByText('Outline colour', { exact: true })).toBeVisible()
    await pane.getByRole('slider', { name: 'Outline' }).fill('0')
    await expect(pane.getByText('Outline colour', { exact: true })).toHaveCount(0)

    // Picking Spark buddy loads its settings (outline 3, accent on) and reveals Accent and Outline colour.
    await who(page).getByRole('radio', { name: 'Spark buddy' }).click()
    await expect(pane.getByText('Accent', { exact: true })).toBeVisible()
    await expect(pane.getByText('Outline colour', { exact: true })).toBeVisible()

    // Choosing Event icon -> None still leaves Character selectable without Undo, and Event icon shows its tip across events.
    const picture = pane.getByRole('radiogroup', { name: 'Image source' })
    const eventIconTab = picture.getByRole('radio', { name: 'Event icon' })
    await expect(eventIconTab).toBeVisible()
    await expect(picture.getByRole('button', { name: 'About Event icon' })).toHaveCount(0)
    await pane.getByRole('button', { name: 'About Event icon' }).click()
    await expect(
      page.getByText('Event icon: the small built-in picture made for this event.'),
    ).toBeVisible()
    await eventIconTab.click()
    await expect(who(page)).toHaveCount(0)
    await picture.getByRole('radio', { name: 'Your file' }).click()
    await expect(
      pane
        .getByRole('combobox', { name: 'Picture or video from your library' })
        .locator('option')
        .first(),
    ).toHaveText('Event icon')
    await picture.getByRole('radio', { name: 'None' }).click()
    await picture.getByRole('radio', { name: 'Character' }).click()
    await expect(who(page)).toBeVisible()
    await expect(who(page).getByRole('radio', { name: 'Spark buddy' })).toBeChecked()

    // Alert saved with a plate shows Plate colour + Remove plate; Remove plate drops it and Undo brings it back.
    await page.getByRole('button', { name: 'Discard', exact: true }).click()
    await demo(
      page,
      `async (d) => {
        const hdrs = { Authorization: 'Bearer demo-session', 'content-type': 'application/json' }
        const r = await d.fetch(d.base + '/api/v1/designs/builtin.sparky-peeks/duplicate', { method: 'POST', headers: hdrs, body: '{}' })
        const copy = await r.json()
        copy.content.events.follow.variations[0].look.plate = true
        await d.fetch(d.base + '/api/v1/designs/' + copy.id, { method: 'PUT', headers: hdrs, body: JSON.stringify(copy) })
        location.hash = '#/designer/' + copy.id
      }`,
    )
    await layoutSettled(page)
    await expect(pane.getByText('Plate', { exact: true })).toBeVisible()
    await pane.getByRole('button', { name: 'Remove plate' }).click()
    await expect(pane.getByText('Plate', { exact: true })).toHaveCount(0)
    await expect(pane.getByRole('button', { name: 'Remove plate' })).toHaveCount(0)
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(pane.getByText('Plate', { exact: true })).toBeVisible()
    await expect(pane.getByRole('button', { name: 'Remove plate' })).toBeVisible()
  })

  test('Text tab shows Font size (16-120 px) without S/M/L/XL and loads Script fonts (Dancing Script, Lobster) in preview', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'Text' }).click()
    await layoutSettled(page)
    const pane = inspectorPane(page)

    await expect(pane.getByRole('slider', { name: 'Font size' })).toBeVisible()
    await expect(pane.getByRole('radiogroup', { name: 'Size' })).toHaveCount(0)
    await expect(pane.getByText('Exact size', { exact: true })).toHaveCount(0)
    await expect(pane.getByRole('textbox', { name: 'Font size value' })).toBeVisible()
    await expect(pane.getByRole('slider', { name: 'Weight' })).toBeVisible()

    // Script font check: Dancing Script and Lobster both update .fa-title font-family and load in document.fonts
    await page.getByTestId('font-styles').getByRole('button', { name: 'Script' }).click()
    for (const family of ['Dancing Script', 'Lobster'] as const) {
      await page.getByTestId('font-tiles').getByRole('button', { name: family }).click()
      await expect
        .poll(async () =>
          page.evaluate(async (fam) => {
            await document.fonts.ready
            const sr = document.querySelector(
              '[aria-label$="alert preview"] .fc-design-host',
            )?.shadowRoot
            const title = sr?.querySelector<HTMLElement>('.fa-title')
            const ff = title ? getComputedStyle(title).fontFamily : ''
            const loaded = [...document.fonts].some(
              (f) => f.family.replace(/^["']|["']$/g, '') === fam && f.status === 'loaded',
            )
            const checked = document.fonts.check(`16px "${fam}"`)
            return { ff, loaded, checked }
          }, family),
        )
        .toMatchObject({
          ff: expect.stringMatching(new RegExp(family, 'i')),
          loaded: true,
          checked: true,
        })
    }
  })

  test('D4: Send to stream sends matching amount for variation and warns plainly when condition cannot be met', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)
    const nav = page.getByRole('navigation', { name: 'Alert events' })

    // Add a Tip variation (Amount >= 1,000, above the 500 default sample) on a saved copy and send without typing Test amount.
    await nav.getByRole('button', { name: /^Tip/ }).click()
    await nav
      .getByRole('list', { name: 'Tip looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await inspectorPane(page).getByRole('spinbutton', { name: 'Amount', exact: true }).fill('1000')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled()

    await demo(
      page,
      `(d) => {
        const real = d.test.bind(d)
        window.__testBodies = []
        d.test = (b) => { window.__testBodies.push(b); return real(b) }
      }`,
    )

    await page.getByRole('button', { name: 'Send to stream' }).click()
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { __testBodies: { amount?: number }[] }).__testBodies,
        ),
      )
      .toHaveLength(1)
    const sent = await page.evaluate(
      () => (window as unknown as { __testBodies: { amount?: number }[] }).__testBodies[0],
    )
    expect(sent?.amount).toBe(1000)

    // Switch to Sub -> Add look (Tier 2+ cannot be set by /api/v1/test) -> plain notice names "Every sub".
    await nav.getByRole('button', { name: /^Sub/ }).click()
    await nav
      .getByRole('list', { name: 'Sub looks' })
      .getByRole('button', { name: 'Add look' })
      .click()
    await expect(page.getByTestId('stream-test-mismatch')).toContainText('Every sub')
  })

  test('D5: Motion tab omits Vignette pulse and shows Zoomed placement note', async ({ page }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'Motion' }).click()
    await layoutSettled(page)
    const pane = inspectorPane(page)
    await expect(pane.getByText(/Real size \(as on stream\)/i)).toBeVisible()
    await expect(pane.getByText('Vignette pulse')).toHaveCount(0)
    await expect(pane.getByText(/rainbow Backdrop dot/i)).toBeVisible()
  })

  test('Timeline numbers are typeable, respect limits, and keep handles', async ({ page }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const picks = page.getByTestId('motion-picks')
    await picks.getByRole('combobox', { name: 'Entrance' }).selectOption('fade')
    await picks.getByRole('combobox', { name: 'Exit' }).selectOption('fade')

    const timeline = page.getByRole('region', { name: 'Timeline' })
    const inBox = timeline.getByRole('textbox', { name: 'Entrance length value' })
    const outBox = timeline.getByRole('textbox', { name: 'Exit length value' })
    const delayBox = timeline.getByRole('textbox', { name: 'Text delay value' })
    const totalBox = timeline.getByRole('textbox', { name: 'Alert length value' })

    await expect(inBox).toBeVisible()
    await expect(outBox).toBeVisible()
    await expect(delayBox).toBeVisible()
    await expect(totalBox).toBeVisible()

    // "1,500" in ms field (max 1500) reads 1500
    await inBox.click()
    await page.keyboard.type('1,500')
    await page.keyboard.press('Enter')
    await expect(inBox).toHaveValue('1500')
    await expect(timeline.getByRole('slider', { name: 'Entrance length' })).toHaveAttribute(
      'aria-valuenow',
      '1500',
    )

    // Undo reverts in one step
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(inBox).not.toHaveValue('1500')

    // "1,5" in Alert length (s field) reads 1.5 s and clamps to exact endMin (>= 2.0s and above in + out + 300ms)
    const inVal = Number(await inBox.inputValue())
    const outVal = Number(await outBox.inputValue())
    const expectedMinS = (
      Math.max(2000, Math.ceil((inVal + outVal + 300) / 500) * 500) / 1000
    ).toFixed(1)
    await totalBox.click()
    await page.keyboard.type('1,5')
    await page.keyboard.press('Enter')
    await expect(totalBox).toHaveValue(expectedMinS)
  })

  test('Range stacks label and number above full-width slider when narrower than 210px and keeps forced-colors focus outline', async ({
    page,
  }) => {
    // Default panel (440px): custom offsets 2-column grid gives each Range < 210px
    await open(page, 'alerts/follow')
    await layoutSettled(page)
    await page.getByRole('button', { name: 'Custom', exact: true }).click()

    const slider = page.getByRole('slider', { name: 'Text across' })
    const numberBox = page.getByRole('textbox', { name: 'Text across value' })
    await expect(slider).toBeVisible()
    await expect(numberBox).toBeVisible()

    const defaultMetrics = await page.evaluate(() => {
      const boxes = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="range"]'))
      const textAcross = boxes.find((el) => {
        const lbl = document.querySelector<HTMLLabelElement>(`label[for="${el.id}"]`)
        return lbl?.textContent?.trim() === 'Text across'
      })!
      const lbl = document.querySelector<HTMLElement>(`label[for="${textAcross.id}"]`)!
      const num = document.querySelector<HTMLElement>('input[aria-label="Text across value"]')!
      return {
        sliderW: textAcross.getBoundingClientRect().width,
        sliderTop: textAcross.getBoundingClientRect().top,
        labelTop: lbl.getBoundingClientRect().top,
        numTop: num.getBoundingClientRect().top,
      }
    })
    expect(defaultMetrics.sliderW).toBeGreaterThan(150)
    expect(Math.abs(defaultMetrics.labelTop - defaultMetrics.numTop)).toBeLessThan(8)
    expect(defaultMetrics.sliderTop).toBeGreaterThan(defaultMetrics.numTop + 10)

    // Forced-colors mode gives .fc-range:focus-visible a real outline
    await page.emulateMedia({ forcedColors: 'active' })
    await slider.focus()
    await page.keyboard.press('ArrowRight')
    await expect(slider).toBeFocused()
    const outlineStyle = await slider.evaluate((el) => {
      const cs = getComputedStyle(el)
      return {
        focusVisible: el.matches(':focus-visible'),
        style: cs.outlineStyle,
        width: parseFloat(cs.outlineWidth),
      }
    })
    expect(outlineStyle.focusVisible).toBe(true)
    expect(outlineStyle.style).not.toBe('none')
    expect(outlineStyle.width).toBeGreaterThan(0)
    await page.emulateMedia({ forcedColors: 'none' })

    // Narrowest panel (300px): custom offsets grid collapses to 1 column cleanly with wide sliders
    await page.addInitScript(() => localStorage.setItem('fc-alerts-dock-right', '300'))
    await page.reload()
    await page.getByRole('button', { name: 'Custom', exact: true }).click()
    const narrowSliderW = await page
      .getByRole('slider', { name: 'Text across' })
      .evaluate((el) => el.getBoundingClientRect().width)
    expect(narrowSliderW).toBeGreaterThan(140)
  })

  test('Test amount 0 shows field error and refuses to send', async ({ page }) => {
    await open(page, 'alerts/follow')
    await page
      .getByRole('navigation', { name: 'Alert events' })
      .getByRole('button', { name: /^Tip/ })
      .first()
      .click()
    await layoutSettled(page)

    await demo(
      page,
      `(d) => {
        const real = d.test.bind(d)
        window.__zeroTestBodies = []
        d.test = (b) => { window.__zeroTestBodies.push(b); return real(b) }
      }`,
    )

    const amt = page.getByRole('spinbutton', { name: 'Test amount' })
    await amt.fill('0')
    await expect(amt).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator('#test-amount-error')).toContainText(/above 0/i)
    await page.getByRole('button', { name: 'Send to stream' }).click()
    expect(
      await page.evaluate(
        () => (window as unknown as { __zeroTestBodies: unknown[] }).__zeroTestBodies.length,
      ),
    ).toBe(0)
  })
})

test.describe('Option A Look panel, upload states, and 375px layout', () => {
  test('renders grouped cards, 2-col layout option cards, underline image-source tabs, and unified upload with error reasons', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const pane = inspectorPane(page)
    await expect(pane.getByTestId('alert-design-card')).toBeVisible()
    await expect(pane.getByRole('region', { name: 'Layout and image' })).toBeVisible()
    await expect(pane.getByRole('heading', { name: 'Colours and plate' })).toBeVisible()
    await expect(pane.getByRole('radiogroup', { name: 'Shadow' })).toBeVisible()

    // Layout cards sit in a 2-column grid with a check badge on the picked card.
    const leftCard = pane.getByRole('button', { name: 'Image left', exact: true })
    await leftCard.click()
    await expect(leftCard).toHaveAttribute('aria-pressed', 'true')
    await expect(leftCard.locator('.fc-layout-check svg')).toHaveCount(1)
    const layoutCols = await pane.locator('.fc-layout-grid').evaluate((el) => {
      return getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
    })
    expect(layoutCols).toBe(2)

    // Image source underline tabs switch cleanly with sliding indicator, stay single-line, and move with keyboard arrows.
    const tabs = pane.getByRole('radiogroup', { name: 'Image source' })
    const desktopTabCheck = await tabs.evaluate((el) => {
      return [...el.querySelectorAll<HTMLElement>('[role="radio"]')].map((tab) => {
        const range = document.createRange()
        range.selectNodeContents(tab)
        const fontSize = parseFloat(getComputedStyle(tab).fontSize)
        return {
          text: tab.textContent?.trim(),
          lines: range.getClientRects().length,
          fits: tab.scrollWidth <= tab.clientWidth + 1,
          fontSize,
        }
      })
    })
    for (const t of desktopTabCheck) {
      expect(t.lines, `${t.text} wrapped at 1280px`).toBe(1)
      expect(t.fits, `${t.text} overflowed at 1280px`).toBe(true)
      expect(t.fontSize).toBeGreaterThanOrEqual(13)
    }
    const yourFile = tabs.getByRole('radio', { name: 'Your file' })
    await yourFile.click()
    await expect(yourFile).toBeChecked()
    await expect(tabs.locator('.fc-media-indicator')).toBeVisible()

    // Upload control keeps dropdown + solid accent button in the same row, with size note below.
    const uploadBox = pane.locator('[data-media-upload]').first()
    await expect(uploadBox).toBeVisible()
    const uploadBtn = uploadBox.getByRole('button', { name: /Upload/ })
    const selectBox = uploadBox.locator('select')
    const [selRect, btnRect] = await Promise.all([selectBox.boundingBox(), uploadBtn.boundingBox()])
    expect(Math.abs(selRect!.y - btnRect!.y)).toBeLessThan(8)
    await expect(uploadBox.locator('.fc-spec-note')).toContainText(
      'PNG, JPEG, GIF or WebP up to 10 MB',
    )

    // Wrong file type displays clear inline error reason + Pick another action.
    await uploadBox.locator('input[type="file"]').setInputFiles({
      name: 'bad-file.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not an image'),
    })
    const err = uploadBox.getByRole('alert')
    await expect(err).toContainText('Wrong file type (.txt)')
    await expect(uploadBox.getByRole('button', { name: 'Pick another' })).toBeVisible()

    // Sound upload uses the exact same control style and error messages.
    await page.getByRole('tab', { name: 'Sound' }).click()
    const soundUpload = pane.locator('[data-media-upload]')
    await expect(soundUpload.locator('.fc-spec-note')).toContainText('MP3, OGG or WAV')
    await soundUpload.locator('input[type="file"]').setInputFiles({
      name: 'not-audio.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('plain text'),
    })
    await expect(soundUpload.getByRole('alert')).toContainText('Wrong file type (.txt)')
  })

  test('keeps 2-column compact icon-over-label layout cards, stacks shadow/media cleanly, with >= 40px tap targets and zero overflow at 375px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 })
    await open(page, 'alerts/follow')
    await layoutSettled(page)
    await page.getByRole('tab', { name: 'Look' }).click()

    const pane = inspectorPane(page)
    await expect(pane.getByTestId('alert-design-card')).toBeVisible()

    const metrics = await page.evaluate(() => {
      const paneEl = document.querySelector('#designer-pane')!
      const layoutGrid = paneEl.querySelector('.fc-layout-grid')!
      const shadowGrid = paneEl.querySelector('.fc-shadow-grid')!
      const mediaTabs = paneEl.querySelector('.fc-media-tabs')!
      const cols = (el: Element) =>
        getComputedStyle(el).gridTemplateColumns.trim().split(/\s+/).length
      const tapHeights = [
        ...paneEl.querySelectorAll<HTMLElement>(
          '.fc-layout-card, .fc-media-tab, .fc-shadow-chip, [data-testid="alert-design-card"] button',
        ),
      ].map((el) => el.getBoundingClientRect().height)
      const layoutCardsIconOverLabel = [
        ...paneEl.querySelectorAll<HTMLElement>('.fc-layout-card'),
      ].every((card) => {
        const dia = card.querySelector<HTMLElement>('.fc-layout-dia')!.getBoundingClientRect()
        const lbl = card.querySelector<HTMLElement>('.fc-layout-label')!.getBoundingClientRect()
        return dia.bottom <= lbl.top + 2
      })
      const mediaTabsSingleLine = [
        ...mediaTabs.querySelectorAll<HTMLElement>('[role="radio"]'),
      ].every((tab) => {
        const range = document.createRange()
        range.selectNodeContents(tab)
        return (
          range.getClientRects().length === 1 &&
          tab.scrollWidth <= tab.clientWidth + 1 &&
          parseFloat(getComputedStyle(tab).fontSize) >= 13
        )
      })
      return {
        noHorizontalOverflow: document.documentElement.scrollWidth <= window.innerWidth,
        layoutCols: cols(layoutGrid),
        layoutCardsIconOverLabel,
        shadowCols: cols(shadowGrid),
        mediaTabCols: cols(mediaTabs),
        mediaTabsSingleLine,
        minTapHeight: Math.min(...tapHeights),
      }
    })
    expect(metrics.noHorizontalOverflow).toBe(true)
    expect(metrics.layoutCols).toBe(2)
    expect(metrics.layoutCardsIconOverLabel).toBe(true)
    expect(metrics.shadowCols).toBe(1)
    expect(metrics.mediaTabCols).toBe(1)
    expect(metrics.mediaTabsSingleLine).toBe(true)
    expect(metrics.minTapHeight).toBeGreaterThanOrEqual(40)
  })
})
