import { expect, test, type Page } from '@playwright/test'
import { open } from './helpers'

test.use({ viewport: { width: 1440, height: 900 } })

async function inspectCharacterAlerts(page: Page) {
  const montserratLoaded = await page.evaluate(async () => {
    await document.fonts.load('800 56px Montserrat', 'NovaRiver just followed!')
    await document.fonts.ready
    return [...document.fonts].some(
      (f) => f.family.replace(/["']/g, '') === 'Montserrat' && f.status === 'loaded',
    )
  })
  expect(montserratLoaded, 'Montserrat webfont loaded').toBe(true)

  await expect
    .poll(() =>
      page.evaluate(() => {
        const settled = (host: Element | null) => {
          const title = host?.shadowRoot?.querySelector('.fa-title')
          if (!title) return false
          const chars = Array.from(title.querySelectorAll<HTMLElement>('.ch'))
          return (
            chars.length > 0 && chars.every((c) => parseFloat(getComputedStyle(c).opacity) > 0.9)
          )
        }
        const mainHost = document.querySelector('[aria-label$="alert preview"] .fc-design-host')
        const btns = Array.from(
          document.querySelectorAll<HTMLElement>(
            '[role="radiogroup"][aria-label="Character"] [role="radio"]',
          ),
        )
        return (
          settled(mainHost) &&
          btns.length === 8 &&
          btns.every((b) =>
            Boolean(b.querySelector('.fc-design-host')?.shadowRoot?.querySelector('.fa-graphic')),
          )
        )
      }),
    )
    .toBe(true)

  return page.evaluate(() => {
    const isDarkOpaqueColor = (colorStr: string) => {
      const m = colorStr.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/)
      if (!m) return false
      const r = Number(m[1])
      const g = Number(m[2])
      const b = Number(m[3])
      const a = m[4] === undefined ? 1 : Number(m[4])
      return r < 50 && g < 50 && b < 50 && a >= 0.75
    }
    const inspectTitle = (host: Element | null) => {
      const sr = host?.shadowRoot
      const card = sr?.querySelector<HTMLElement>('.fa')
      const title = sr?.querySelector<HTMLElement>('.fa-title')
      if (!card || !title) return null
      const cs = getComputedStyle(title)
      const olEl = sr?.querySelector<HTMLElement>('.fa-title-ol') ?? title
      const olCs = getComputedStyle(olEl)
      const strokeWidth = parseFloat(cs.webkitTextStrokeWidth || '0') || 0
      const strokeDark = isDarkOpaqueColor(cs.webkitTextStrokeColor)
      const hasDarkStroke = strokeWidth > 0 && strokeDark
      const hardShadows = [
        ...olCs.textShadow.matchAll(/(rgba?\([^)]*\))\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/g),
      ]
        .filter((m) => parseFloat(m[4]!) === 0 && isDarkOpaqueColor(m[1]!))
        .map((m) => ({ x: parseFloat(m[2]!), y: parseFloat(m[3]!) }))
      const hasFourWayShadow =
        hardShadows.some((s) => s.x < 0) &&
        hardShadows.some((s) => s.x > 0) &&
        hardShadows.some((s) => s.y < 0) &&
        hardShadows.some((s) => s.y > 0)
      const chars = Array.from(title.querySelectorAll<HTMLElement>('.ch'))
      const titleRect = title.getBoundingClientRect().toJSON()
      const glyphLeft = chars.length
        ? Math.min(...chars.map((c) => c.getBoundingClientRect().left))
        : titleRect.left
      const glyphRight = chars.length
        ? Math.max(...chars.map((c) => c.getBoundingClientRect().right))
        : titleRect.right
      return {
        graphic: card.dataset.g ?? '',
        text: (title.textContent ?? '').replace(/\s+/g, ' ').trim(),
        hlCount: title.querySelectorAll('.w.hl').length,
        charCount: chars.length,
        allVisible:
          chars.length > 0 && chars.every((c) => parseFloat(getComputedStyle(c).opacity) > 0.9),
        font: cs.fontFamily,
        strokeWidth,
        strokeDark,
        paintOrder: cs.paintOrder,
        hasOutlineStyle: hasFourWayShadow || hasDarkStroke,
        titleRect,
        glyphLeft,
        glyphRight,
      }
    }

    const stage = document.querySelector('[aria-label$="alert preview"]')!
    const mainHost = stage.querySelector('.fc-design-host')
    const tiles = Array.from(
      document.querySelectorAll<HTMLElement>(
        '[role="radiogroup"][aria-label="Character"] [role="radio"]',
      ),
    ).map((btn) => {
      const fig = btn.querySelector('figure')!
      const sr = fig.querySelector('.fc-design-host')?.shadowRoot
      const graphicEl = sr?.querySelector<HTMLElement>('.fa-graphic')
      const titleText = sr?.querySelector<HTMLElement>('.fa-title')?.textContent?.trim() ?? ''
      const bodyText = sr?.querySelector<HTMLElement>('.fa-body')?.textContent?.trim() ?? ''
      return {
        name: btn.getAttribute('aria-label'),
        tileRect: btn.getBoundingClientRect().toJSON(),
        figRect: fig.getBoundingClientRect().toJSON(),
        graphic: graphicEl?.dataset.g ?? '',
        graphicRect: graphicEl?.getBoundingClientRect().toJSON() ?? null,
        titleText,
        bodyText,
      }
    })
    return {
      stageRect: stage.getBoundingClientRect().toJSON(),
      main: inspectTitle(mainHost),
      tiles,
    }
  })
}

test.describe('Character tile cards', () => {
  test('renders one clean card per character with edge-to-edge borderless thumbnails and ring-only selection', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const group = page.getByRole('radiogroup', { name: 'Character' })
    const radios = group.getByRole('radio')
    await expect(radios).toHaveCount(8)
    await expect.poll(() => group.locator('figure').count()).toBe(8)

    const readMetrics = () =>
      group.evaluate((el) =>
        Array.from(el.querySelectorAll<HTMLButtonElement>('[role="radio"]')).map((btn) => {
          const thumbWrap = btn.children[0] as HTMLElement
          const fig = thumbWrap.querySelector('figure')!
          const label = btn.children[1] as HTMLElement
          const btnCs = getComputedStyle(btn)
          const wrapCs = getComputedStyle(thumbWrap)
          const figCs = getComputedStyle(fig)
          const labelCs = getComputedStyle(label)
          const br = btn.getBoundingClientRect()
          const fr = fig.getBoundingClientRect()
          return {
            name: btn.getAttribute('aria-label'),
            checked: btn.getAttribute('aria-checked') === 'true',
            btn: {
              borderTop: btnCs.borderTopWidth,
              borderRadius: btnCs.borderRadius,
              boxShadow: btnCs.boxShadow,
              overflow: btnCs.overflow,
            },
            wrap: {
              borderTop: wrapCs.borderTopWidth,
              borderRight: wrapCs.borderRightWidth,
              borderBottom: wrapCs.borderBottomWidth,
              borderLeft: wrapCs.borderLeftWidth,
              borderRadius: wrapCs.borderRadius,
              boxShadow: wrapCs.boxShadow,
            },
            fig: {
              borderTop: figCs.borderTopWidth,
              borderRight: figCs.borderRightWidth,
              borderBottom: figCs.borderBottomWidth,
              borderLeft: figCs.borderLeftWidth,
              borderRadius: figCs.borderRadius,
            },
            label: {
              borderTop: labelCs.borderTopWidth,
              borderRight: labelCs.borderRightWidth,
              borderBottom: labelCs.borderBottomWidth,
              borderLeft: labelCs.borderLeftWidth,
              borderRadius: labelCs.borderRadius,
            },
            inset: {
              left: Math.abs(fr.left - br.left),
              top: Math.abs(fr.top - br.top),
              right: Math.abs(br.right - fr.right),
            },
          }
        }),
      )

    const metrics = await readMetrics()
    const selected = metrics.filter((m) => m.checked)
    const unselected = metrics.filter((m) => !m.checked)
    expect(selected).toHaveLength(1)
    expect(unselected).toHaveLength(7)

    for (const m of metrics) {
      expect(m.btn.borderTop, `${m.name} outer button border`).toBe('0px')
      expect(m.btn.borderRadius, `${m.name} card radius`).toBe('10px')
      expect(m.btn.overflow, `${m.name} clips thumbnail`).toBe('hidden')
      expect(m.btn.boxShadow, `${m.name} card ring`).not.toBe('none')

      expect(m.wrap.borderTop, `${m.name} thumb wrapper top`).toBe('0px')
      expect(m.wrap.borderRight, `${m.name} thumb wrapper right`).toBe('0px')
      expect(m.wrap.borderBottom, `${m.name} thumb wrapper bottom`).toBe('0px')
      expect(m.wrap.borderLeft, `${m.name} thumb wrapper left`).toBe('0px')
      expect(m.wrap.borderRadius, `${m.name} thumb wrapper radius`).toBe('0px')
      expect(m.wrap.boxShadow, `${m.name} thumb wrapper shadow`).toBe('none')

      expect(m.fig.borderTop, `${m.name} figure top`).toBe('0px')
      expect(m.fig.borderRight, `${m.name} figure right`).toBe('0px')
      expect(m.fig.borderBottom, `${m.name} figure bottom`).toBe('0px')
      expect(m.fig.borderLeft, `${m.name} figure left`).toBe('0px')
      expect(m.fig.borderRadius, `${m.name} figure radius`).toBe('0px')

      expect(m.label.borderTop, `${m.name} divider`).toBe('1px')
      expect(m.label.borderRight, `${m.name} label right`).toBe('0px')
      expect(m.label.borderBottom, `${m.name} label bottom`).toBe('0px')
      expect(m.label.borderLeft, `${m.name} label left`).toBe('0px')
      expect(m.label.borderRadius, `${m.name} label radius`).toBe('0px')

      expect(m.inset.left, `${m.name} left edge-to-edge`).toBeLessThanOrEqual(0.5)
      expect(m.inset.top, `${m.name} top edge-to-edge`).toBeLessThanOrEqual(0.5)
      expect(m.inset.right, `${m.name} right edge-to-edge`).toBeLessThanOrEqual(0.5)
    }

    const pickedShadow = selected[0]!.btn.boxShadow
    const idleShadow = unselected[0]!.btn.boxShadow
    expect(pickedShadow).not.toBe(idleShadow)

    // Switching selection moves only the outer card ring and leaves thumbnails borderless.
    await group.getByRole('radio', { name: 'Spark buddy' }).click()
    await expect
      .poll(async () => {
        const after = await readMetrics()
        const buddy = after.find((m) => m.name === 'Spark buddy')!
        return (
          buddy.checked && buddy.btn.boxShadow === pickedShadow && buddy.fig.borderTop === '0px'
        )
      })
      .toBe(true)

    // Motion option rows do not nest a second framed card inside each swatch.
    await page.getByRole('tab', { name: 'Motion' }).click()
    await page.getByTestId('motion-in-trigger').click()
    const motionRows = page.locator('[data-testid="motion-in-listbox"] [role="option"]')
    await expect(motionRows.first()).toBeVisible()
    const motionIssues = await motionRows.evaluateAll((btns) =>
      btns
        .map((btn) => {
          const swatch = btn.querySelector('span[aria-hidden="true"]')
          const sr = swatch?.querySelector('.fc-swatch')?.shadowRoot
          const stage = sr?.querySelector<HTMLElement>('.st')
          const card = sr?.querySelector<HTMLElement>('.c')
          return {
            hasFigure: btn.querySelector('figure') !== null,
            stageBorder: stage ? getComputedStyle(stage).borderTopWidth : 'missing',
            cardBorder: card ? getComputedStyle(card).borderTopWidth : 'missing',
          }
        })
        .filter((x) => x.hasFigure || x.stageBorder !== '0px' || x.cardBorder !== '0px'),
    )
    expect(motionIssues).toEqual([])
  })

  test('all character tiles show centered character art with no words, and live preview keeps Montserrat, dark outline, and full message', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    const group = page.getByRole('radiogroup', { name: 'Character' })
    const radios = group.getByRole('radio')
    await expect(radios).toHaveCount(8)
    await expect(
      radios.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label'))),
    ).resolves.toEqual([
      'Sparky peeks',
      'Sparky cheers',
      'Sparky reacts',
      'Sparky presents',
      'Spark buddy',
      'Spark burst',
      'Spark glow',
      'Spark snap',
    ])
    await expect.poll(() => group.locator('figure .fc-design-host').count()).toBe(8)
    const snapshot = await inspectCharacterAlerts(page)

    expect(snapshot.main).not.toBeNull()
    expect(snapshot.main!.text).toBe('NovaRiver just followed!')
    expect(snapshot.main!.hlCount).toBeGreaterThanOrEqual(1)
    expect(snapshot.main!.charCount).toBeGreaterThanOrEqual(10)
    expect(snapshot.main!.allVisible).toBe(true)
    expect(snapshot.main!.font).toMatch(/Montserrat/i)
    expect(snapshot.main!.hasOutlineStyle).toBe(true)

    expect(snapshot.tiles).toHaveLength(8)
    for (const tile of snapshot.tiles) {
      expect(tile.graphic, `${tile.name} graphic attribute`).toBeTruthy()
      expect(tile.titleText, `${tile.name} no alert title words`).toBe('')
      expect(tile.bodyText, `${tile.name} no alert body words`).toBe('')
      expect(tile.graphicRect, `${tile.name} rendered character`).not.toBeNull()
      expect(tile.graphicRect!.width, `${tile.name} non-zero width`).toBeGreaterThan(12)
      expect(tile.graphicRect!.height, `${tile.name} non-zero height`).toBeGreaterThan(12)
      expect(tile.graphicRect!.left, `${tile.name} left in tile`).toBeGreaterThanOrEqual(
        tile.tileRect.left - 0.5,
      )
      expect(tile.graphicRect!.right, `${tile.name} right in tile`).toBeLessThanOrEqual(
        tile.tileRect.right + 0.5,
      )
    }
  })

  test('fresh install on Bright snow: active default builtin.sparky-peeks shows readable outline on stage and character-only tiles', async ({
    page,
  }) => {
    await page.addInitScript(() => localStorage.clear())
    await open(page, 'home', 'firstrun&autoplay=0&latency=0')

    // Complete first-run "Start fresh" onboarding so active_alert becomes builtin.sparky-peeks
    // with zero demo seed rules/edits (exact fresh-install engine state).
    await expect(
      page.getByRole('heading', { name: 'Bring your scenes, or start fresh' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(page.getByRole('heading', { name: 'Camera and mic check' })).toBeVisible()
    await page.getByRole('button', { name: 'Continue' }).click()
    await expect(
      page.getByRole('heading', { name: 'What will you use Ferrocast for?' }),
    ).toBeVisible()
    await page.getByRole('button', { name: 'Continue' }).click()
    await page.getByRole('button', { name: 'Use these settings' }).click()
    await page.getByRole('button', { name: 'Skip for now' }).click()
    await expect(
      page.getByRole('heading', { name: /You’re live|Ready when you are/ }),
    ).toBeVisible()

    // Navigate within the fresh-install SPA session (avoid reloading ?firstrun demo memory).
    await page.evaluate(() => {
      location.hash = '#/alerts/follow'
    })

    const group = page.getByRole('radiogroup', { name: 'Character' })
    await expect(group.getByRole('radio')).toHaveCount(8)
    await expect.poll(() => group.locator('figure .fc-design-host').count()).toBe(8)

    const active = await page.evaluate(async () => {
      const d = window.__ferrocastDemo!
      const res = await d.fetch('/api/v1/designs/active-alert', {
        headers: { Authorization: 'Bearer demo-session' },
      })
      return (await res.json()) as { design_id: string | null }
    })
    expect(active.design_id).toBe('builtin.sparky-peeks')

    await page.getByRole('button', { name: 'More backdrops' }).click()
    await expect(page.getByRole('button', { name: 'Bright snow', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.getByRole('button', { name: 'More backdrops' }).click()
    await expect(group.getByRole('radio', { name: 'Sparky peeks' })).toHaveAttribute(
      'aria-checked',
      'true',
    )

    const freshSnapshot = await inspectCharacterAlerts(page)

    expect(freshSnapshot.main).not.toBeNull()
    expect(freshSnapshot.main!.text).toBe('NovaRiver just followed!')
    expect(freshSnapshot.main!.hlCount).toBeGreaterThanOrEqual(1)
    expect(freshSnapshot.main!.allVisible).toBe(true)
    expect(freshSnapshot.main!.font).toMatch(/Montserrat/i)
    expect(freshSnapshot.main!.hasOutlineStyle).toBe(true)
    expect(freshSnapshot.main!.glyphLeft).toBeGreaterThanOrEqual(freshSnapshot.stageRect.left)
    expect(freshSnapshot.main!.glyphRight).toBeLessThanOrEqual(freshSnapshot.stageRect.right)

    expect(freshSnapshot.tiles).toHaveLength(8)
    for (const tile of freshSnapshot.tiles) {
      expect(tile.graphic, `${tile.name} graphic attribute`).toBeTruthy()
      expect(tile.titleText, `${tile.name} no alert title words`).toBe('')
      expect(tile.bodyText, `${tile.name} no alert body words`).toBe('')
      expect(tile.graphicRect, `${tile.name} rendered character`).not.toBeNull()
      expect(tile.graphicRect!.width, `${tile.name} non-zero width`).toBeGreaterThan(12)
      expect(tile.graphicRect!.height, `${tile.name} non-zero height`).toBeGreaterThan(12)
    }
  })
})
