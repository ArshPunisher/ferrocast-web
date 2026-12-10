import { test } from '@playwright/test'
import { open } from './helpers'
test('diag zoomed card', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __log: string[] }
    w.__log = []
    const t0 = performance.now()
    const gb = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function (this: Element) {
      const r = gb.call(this)
      try {
        if (this.classList?.contains('fa')) {
          const host = (this.getRootNode() as ShadowRoot).host as HTMLElement | undefined
          const scene = host?.parentElement
          if (scene?.style.width === '1920px' && scene.style.visibility === 'hidden') {
            const t = (this.getRootNode() as ShadowRoot).querySelector<HTMLElement>('.fa-title')
            w.__log.push(
              `probe t=${Math.round(performance.now() - t0)} faW=${r.width.toFixed(1)} titleW=${t?.getBoundingClientRect().width.toFixed(1)} txt=${(t?.textContent ?? '').slice(0, 26)} mont=${Array.from(document.fonts).filter((f) => f.family.includes('Montserrat')).map((f) => f.status).join(',')}`,
            )
          }
        }
      } catch {}
      return r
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
    return r + '\nLOG\n' + (window as unknown as { __log: string[] }).__log.slice(-10).join('\n') + '\nTAGS ' + ((globalThis as { __fcM?: string[] }).__fcM ?? []).slice(-12).join(' | ')
  })
  console.log('DIAG ' + out)
})
