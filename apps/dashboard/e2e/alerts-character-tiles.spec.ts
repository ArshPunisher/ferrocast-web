import { expect, test } from '@playwright/test'
import { open } from './helpers'

test.use({ viewport: { width: 1440, height: 900 } })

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
      expect(m.btn.borderRadius, `${m.name} card radius`).toBe('12px')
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

    // Motion option tiles do not nest a second framed card inside each swatch.
    await page.getByRole('tab', { name: 'Motion' }).click()
    const motionRows = page.locator('#motion-sec-in > button[aria-pressed]')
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
})
