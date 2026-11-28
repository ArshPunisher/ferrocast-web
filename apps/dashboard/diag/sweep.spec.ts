/* eslint-disable no-console */
import { expect, test } from '@playwright/test'
import { open, openSidebar, settled } from '../e2e/helpers'

const VPS = [
  { width: 1280, height: 800 },
  { width: 1024, height: 600 },
  { width: 900, height: 700 },
  { width: 375, height: 812 },
] as const
const CORE = [
  'home',
  'studio/golive',
  'studio/vertical',
  'chat',
  'alerts',
  'alerts/sub',
  'overlays',
  'overlays/ov-main',
]

test('sweep with frame and media-query logging', async ({ page }, info) => {
  await openSidebar(page)
  await page.setViewportSize(VPS[0])
  await open(page, CORE[0]!, 'autoplay=0&latency=0&studioEngine=1')
  await page.evaluate(() => {
    const w = window as unknown as { __f: number }
    w.__f = 0
    const tick = () => {
      w.__f++
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    ;(window as unknown as { __mq: string[] }).__mq = []
    const mq = window.matchMedia('(min-width: 1024px) and (min-height: 640px)')
    mq.addEventListener('change', () =>
      (window as unknown as { __mq: string[] }).__mq.push(
        `${mq.matches}@${Math.round(performance.now())}`,
      ),
    )
  })
  for (const route of CORE) {
    await page.evaluate((r) => (location.hash = `#/${r}`), route)
    await expect(page.locator('#main')).toBeVisible()
    await expect(page.locator('#main')).not.toHaveText(/^\s*$/)
    await settled(page)
    for (const vp of VPS) {
      await page.setViewportSize(vp)
      if (route !== 'overlays/ov-main' || vp.width !== 1024) {
        await page.waitForTimeout(50)
        continue
      }
      for (let i = 0; i < 2; i++) {
        const m = await page.evaluate(() => {
          const de = document.documentElement
          const ws = document.querySelector<HTMLElement>('.fc-overlay-workspace')
          const stage = document.querySelector<HTMLElement>('.fc-overlay-stage')
          return {
            t: Math.round(performance.now()),
            frames: (window as unknown as { __f: number }).__f,
            mqEvents: (window as unknown as { __mq: string[] }).__mq.join(','),
            mqNow: window.matchMedia('(min-width: 1024px) and (min-height: 640px)').matches,
            sh: de.scrollHeight,
            ih: window.innerHeight,
            wsH: ws ? Math.round(ws.getBoundingClientRect().height) : null,
            wsPos: ws ? getComputedStyle(ws).position : null,
            stageH: stage ? Math.round(stage.getBoundingClientRect().height) : null,
            stageClass: stage ? stage.className.slice(0, 60) : null,
            aside: (() => {
              const a = document.querySelector('.fc-overlay-workspace aside')
              if (!a) return null
              return {
                w: Math.round(a.getBoundingClientRect().width),
                sh: (a as HTMLElement).scrollHeight,
                kids: Array.from(a.querySelectorAll(':scope > *, :scope > * > *'))
                  .map(
                    (c) =>
                      `${c.tagName.toLowerCase()}.${String(c.getAttribute('class') ?? '').slice(0, 24)}=${Math.round(c.getBoundingClientRect().height)}:${(c.textContent ?? '').trim().slice(0, 24)}`,
                  )
                  .join(' | '),
              }
            })(),
            sbw: window.innerWidth - de.clientWidth,
            asideTree: (() => {
              const a = document.querySelector('.fc-overlay-grid')?.firstElementChild ?? null
              if (!a) return null
              const out: string[] = []
              const walk = (e: Element, depth: number) => {
                if (depth > 4) return
                const r = e.getBoundingClientRect()
                out.push(
                  `${'.'.repeat(depth)}${e.tagName.toLowerCase()}[${String(e.getAttribute('class') ?? '').slice(0, 26)}]=${Math.round(r.height)}${(e as HTMLElement).dataset?.testid ? '#' + (e as HTMLElement).dataset.testid : ''}`,
                )
                for (const c of Array.from(e.children).slice(0, 12)) walk(c, depth + 1)
              }
              walk(a, 0)
              return out.join(' ; ')
            })(),
            ovBox: Array.from(document.querySelectorAll('[data-overlay-preview]'))
              .map(
                (e) =>
                  `${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`,
              )
              .join(','),
            grid: (() => {
              const g = document.querySelector<HTMLElement>('.fc-overlay-grid')
              if (!g) return null
              const cs = getComputedStyle(g)
              const rect = (e: Element) => {
                const r = e.getBoundingClientRect()
                return `${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`
              }
              const asideEl = g.querySelector<HTMLElement>('aside')
              const acs = asideEl ? getComputedStyle(asideEl) : null
              return {
                display: cs.display,
                cols: cs.gridTemplateColumns,
                rows: cs.gridTemplateRows,
                h: cs.height,
                kids: Array.from(g.children)
                  .map((c) => `${c.tagName.toLowerCase()}:${rect(c)}`)
                  .join(' | '),
                aside: acs
                  ? `${acs.position} h=${acs.height} minH=${acs.minHeight} ov=${acs.overflowY} alignSelf=${acs.alignSelf}`
                  : null,
                mqH: window.matchMedia('(min-height: 640px)').matches,
                mqW: window.matchMedia('(min-width: 1024px)').matches,
                iw: window.innerWidth,
                cw: de.clientWidth,
              }
            })(),
            vars: ['--fc-top', '--fc-banners', '--fc-statusbar']
              .map((v) => getComputedStyle(de).getPropertyValue(v).trim())
              .join('/'),
            banners:
              document.querySelector('[data-banners-wrap]')?.getBoundingClientRect().height ?? null,
            mainKids: Array.from(document.querySelector('#main')?.children ?? [])
              .map(
                (c) =>
                  `${c.tagName.toLowerCase()}.${String(c.getAttribute('class') ?? '').slice(0, 30)}=${Math.round(c.getBoundingClientRect().height)}`,
              )
              .join(' | '),
            wsKids: Array.from(ws?.querySelectorAll(':scope > *, :scope > * > *') ?? [])
              .map(
                (c) =>
                  `${c.tagName.toLowerCase()}.${String(c.getAttribute('class') ?? '').slice(0, 28)}=${Math.round(c.getBoundingClientRect().height)}`,
              )
              .join(' | '),
          }
        })
        console.log(`DIAG sweep[${info.repeatEachIndex}] ${i} ${JSON.stringify(m)}`)
        await page.waitForTimeout(500)
      }
    }
  }
})
