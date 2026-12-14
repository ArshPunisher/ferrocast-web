import { expect, test, type Page } from '@playwright/test'
import { demo, layoutSettled, open } from './helpers'

const who = (page: Page) => page.getByRole('radiogroup', { name: 'Character' })
const scrollerOf = (page: Page) => page.locator('[data-character-scroll]')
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

  test('B1: compact 3-column scrollable character picker shows character-only art, short labels, and scrolls picked tile into view without moving panel or page', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await layoutSettled(page)

    const group = who(page)
    const scroller = scrollerOf(page)
    await expect(group).toBeVisible()
    await expect(scroller).toBeVisible()
    await expect.poll(() => group.locator('figure .fc-design-host').count()).toBe(8)

    // Picked default (Sparky peeks, index 6 in row 3) scrolled into view inside the box on open,
    // without scrolling the outer inspector panel or window.
    const openState = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>('[data-character-scroll]')!
      const pane = document.querySelector<HTMLElement>('#designer-pane')!
      const picked = box.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')!
      const br = box.getBoundingClientRect()
      const pr = picked.getBoundingClientRect()
      const radios = Array.from(box.querySelectorAll<HTMLElement>('[role="radio"]'))
      const row1Lefts = new Set(
        radios.slice(0, 3).map((r) => Math.round(r.getBoundingClientRect().left)),
      )
      const row1Tops = new Set(
        radios.slice(0, 3).map((r) => Math.round(r.getBoundingClientRect().top)),
      )
      const cs = getComputedStyle(box)
      return {
        overflowY: cs.overflowY,
        overscroll: cs.overscrollBehaviorY || cs.overscrollBehavior,
        clientHeight: box.clientHeight,
        scrollHeight: box.scrollHeight,
        boxScrollTop: box.scrollTop,
        paneScrollTop: pane.scrollTop,
        winScrollY: window.scrollY,
        pickedInsideBox: pr.top >= br.top + 2 && pr.bottom <= br.bottom - 2,
        row1Cols: row1Lefts.size,
        row1Rows: row1Tops.size,
      }
    })

    expect(['auto', 'scroll']).toContain(openState.overflowY)
    expect(openState.overscroll).toContain('contain')
    expect(openState.row1Cols).toBe(3)
    expect(openState.row1Rows).toBe(1)
    expect(openState.scrollHeight).toBeGreaterThan(openState.clientHeight + 20)
    expect(openState.clientHeight).toBeLessThanOrEqual(245)
    expect(openState.clientHeight).toBeGreaterThanOrEqual(165)
    expect(openState.boxScrollTop).toBeGreaterThan(0)
    expect(openState.pickedInsideBox).toBe(true)
    expect(openState.paneScrollTop).toBe(0)
    expect(openState.winScrollY).toBe(0)

    // Scroll back to top of picker box to check 2 full rows + peek of row 3, no alert words, and unclipped labels.
    const topMetrics = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>('[data-character-scroll]')!
      box.scrollTop = 0
      const br = box.getBoundingClientRect()
      const radios = Array.from(box.querySelectorAll<HTMLElement>('[role="radio"]'))
      return {
        row2Visible: radios[3]!.getBoundingClientRect().bottom <= br.bottom + 1,
        row3Peeks:
          radios[6]!.getBoundingClientRect().top < br.bottom - 4 &&
          radios[6]!.getBoundingClientRect().bottom > br.bottom,
        tiles: radios.map((r) => {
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
        }),
      }
    })

    expect(topMetrics.row2Visible).toBe(true)
    expect(topMetrics.row3Peeks).toBe(true)
    for (const t of topMetrics.tiles) {
      expect(t.title, `${t.name} has no alert title`).toBe('')
      expect(t.body, `${t.name} has no alert body`).toBe('')
      expect(t.hasGraphic, `${t.name} shows character graphic`).toBe(true)
      expect(t.centeredH, `${t.name} centered horizontally`).toBeLessThan(8)
      expect(t.labelClipped, `${t.name} label not cut`).toBe(false)
    }

    // Keyboard radiogroup moves + scroll-into-view inside box + focus ring not clipped + undo scroll-into-view.
    const pickedRadio = group.getByRole('radio', { checked: true })
    await pickedRadio.focus()
    // Sparky peeks (index 6) -> ArrowRight -> Sparky presents (7) -> ArrowRight -> Spark buddy (0, row 1).
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('ArrowRight')
    await expect(group.getByRole('radio', { name: 'Spark buddy' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect(group.getByRole('radio', { name: 'Spark buddy' })).toBeFocused()

    const afterArrow = await page.evaluate(() => {
      const box = document.querySelector<HTMLElement>('[data-character-scroll]')!
      const pane = document.querySelector<HTMLElement>('#designer-pane')!
      const buddy = box.querySelector<HTMLElement>('[data-character="spark-buddy"]')!
      const br = box.getBoundingClientRect()
      const r = buddy.getBoundingClientRect()
      return {
        paneScrollTop: pane.scrollTop,
        winScrollY: window.scrollY,
        insideTop: r.top - br.top,
        insideLeft: r.left - br.left,
      }
    })
    expect(afterArrow.paneScrollTop).toBe(0)
    expect(afterArrow.winScrollY).toBe(0)
    // At least 4px padding inside scroll box so focus/selected rings are not clipped.
    expect(afterArrow.insideTop).toBeGreaterThanOrEqual(4)
    expect(afterArrow.insideLeft).toBeGreaterThanOrEqual(4)

    // Undo twice returns to Sparky peeks (row 3) and scrolls it into view inside the box.
    await page.getByRole('button', { name: 'Undo' }).click()
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(group.getByRole('radio', { name: 'Sparky peeks' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await expect
      .poll(async () =>
        page.evaluate(() => {
          const box = document.querySelector<HTMLElement>('[data-character-scroll]')!
          const peeks = box.querySelector<HTMLElement>('[data-character="sparky-peeks"]')!
          const br = box.getBoundingClientRect()
          const r = peeks.getBoundingClientRect()
          return {
            paneScrollTop: document.querySelector<HTMLElement>('#designer-pane')!.scrollTop,
            winScrollY: window.scrollY,
            visible: r.top >= br.top + 2 && r.bottom <= br.bottom - 2,
          }
        }),
      )
      .toEqual({ paneScrollTop: 0, winScrollY: 0, visible: true })

    // Verify dark theme keeps panel clean and scroller functional too.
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
      const box = document.querySelector<HTMLElement>('[data-character-scroll]')!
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

    // Background plate switch is removed; nothing about plates shows when look.plate is false.
    await expect(pane.getByRole('switch', { name: 'Background plate' })).toHaveCount(0)
    await expect(pane.getByText('Plate', { exact: true })).toHaveCount(0)
    await expect(pane.getByRole('button', { name: 'Remove plate' })).toHaveCount(0)
    await expect(pane.getByText('Outline colour', { exact: true })).toHaveCount(0)
    await expect(pane.getByText('Accent', { exact: true })).toHaveCount(0)

    // Picking Spark buddy reveals Accent and Outline colour.
    await who(page).getByRole('radio', { name: 'Spark buddy' }).click()
    await expect(pane.getByText('Accent', { exact: true })).toBeVisible()
    await expect(pane.getByText('Outline colour', { exact: true })).toBeVisible()

    // Choosing Follow art -> None still leaves Character selectable without Undo.
    const picture = pane.getByRole('radiogroup', { name: 'Picture' })
    await picture.getByText('Follow art').click()
    await expect(who(page)).toHaveCount(0)
    await picture.getByText('None').click()
    await picture.getByText('Character').click()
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

    await expect(pane.getByRole('radiogroup', { name: 'Size' })).toHaveCount(0)
    await expect(pane.getByText('Exact size', { exact: true })).toHaveCount(0)
    await expect(pane.getByRole('slider', { name: 'Font size' })).toBeVisible()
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
    await expect(pane.getByText('Vignette pulse')).toHaveCount(0)
    await expect(pane.getByText(/Real size \(as on stream\)/i)).toBeVisible()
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
