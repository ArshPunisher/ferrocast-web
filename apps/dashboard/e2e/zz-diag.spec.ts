import { test } from '@playwright/test'
import { open } from './helpers'
test('diag zoomed card', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __log: string[] }
    w.__log = []
    const t0 = performance.now()
    const rm = Element.prototype.remove
    Element.prototype.remove = function (this: Element) {
      const el = this as HTMLElement
      if (el.style?.width === '1920px' && el.style?.visibility === 'hidden') {
        const host = Array.from(el.querySelectorAll<HTMLElement>('*')).find((x) => x.shadowRoot) ?? null
        const sr = host?.shadowRoot
        const fa = sr?.querySelector<HTMLElement>('.fa')
        const t = sr?.querySelector<HTMLElement>('.fa-title') ?? sr?.querySelector<HTMLElement>('.fa-text')
        w.__log.push(
          `probe t=${Math.round(performance.now() - t0)} txt=${(sr?.querySelector('.fa-title')?.textContent ?? '').slice(0, 30)} media=${sr?.querySelector('.fa-media')?.getBoundingClientRect().width.toFixed(0)} fa=${fa?.getBoundingClientRect().width.toFixed(1)} font=${t ? getComputedStyle(t).font : '-'} check=${t ? document.fonts.check(getComputedStyle(t).font) : '-'} mont=${Array.from(document.fonts).filter((f) => f.family.includes('Montserrat')).map((f) => f.status).join(',')}`,
        )
      }
      return rm.call(this)
    }
  })
  await open(page, 'alerts/follow')
  await page.waitForTimeout(6_000)
  const out = await page.evaluate(() => {
    const f = document.querySelector('figure[aria-label$="alert preview"]')!
    const s = f.getBoundingClientRect()
    let r = 'none'
    for (const el of Array.from(f.querySelectorAll('*'))) {
      const sr = el.shadowRoot
      const card = sr?.querySelector<HTMLElement>('.fa')
      if (!card) continue
      const t = sr!.querySelector<HTMLElement>('.fa-title') ?? sr!.querySelector<HTMLElement>('.fa-text')
      r = `sw=${s.width} cw=${card.getBoundingClientRect().width.toFixed(1)} ratio=${(card.getBoundingClientRect().width / s.width).toFixed(4)} font=${t ? getComputedStyle(t).font : '-'} zoomStyle=${(el as HTMLElement).style.cssText.slice(0, 120)} parent=${(el.parentElement as HTMLElement).style.cssText.slice(0, 160)}`
      break
    }
    return r + '\nLOG\n' + (window as unknown as { __log: string[] }).__log.filter((l) => !l.includes('fa=undefined')).slice(-14).join('\n')
  })
  console.log('DIAG ' + out)
})
