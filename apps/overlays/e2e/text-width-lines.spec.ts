// Real-browser text width & line clamping (Chromium + WebKit, item #64):
// verifies Narrow/Normal/Wide rendered widths, 1/2/3 line clamp counts, font auto-shrink,
// unbroken viewer `{name}` tokens with message-part ellipsis, emoji clusters, and CJK/Devanagari/Arabic scripts.

import { expect, test, type Page } from '@playwright/test'

type LookPatch = {
  layout?: 'above' | 'left' | 'right' | 'over' | 'text' | 'custom'
  title?: string
  body?: string
  text_width?: 'narrow' | 'normal' | 'wide'
  text_lines?: 1 | 2 | 3
  font_size?: number
  font_family?: string
  uppercase?: boolean
  media_size?: number
  position?: 'tl' | 'tc' | 'tr' | 'ml' | 'mc' | 'mr' | 'bl' | 'bc' | 'br'
  text_anim?: string
  text_loop?: string
  viewer_name?: string
}

type Demo = {
  engine: {
    ingest(kind: unknown, platform: string, origin: string, opts?: { design?: unknown }): unknown
  }
  client: {
    testAlert(r: { kind: string; design_id?: string; from?: string }): Promise<unknown>
    duplicateDesign(id: string): Promise<{ id: string }>
    design(id: string): Promise<{
      schema: number
      content: {
        events: Record<
          string,
          {
            variations: {
              look: {
                layout: string
                title: string
                body: string
                media_size: number
                text_width?: 'narrow' | 'normal' | 'wide'
                text_lines?: 1 | 2 | 3
                font: { family: string; size: number; uppercase: boolean }
                anim: { text: string; text_loop?: string }
                motion?: { position?: string }
              }
            }[]
          }
        >
      }
    }>
    saveDesign(d: unknown): Promise<{ schema: number }>
  }
}

async function open(page: Page) {
  await page.goto('/?demo&quiet')
  await page.waitForSelector('html[data-ready="1"]', { state: 'attached' })
}

async function playCustomAlert(page: Page, patch: LookPatch, evKind: 'follow' | 'tip' = 'tip') {
  return page.evaluate(
    async ({ p, kind }) => {
      const d = (window as unknown as { __ferroDemo: Demo }).__ferroDemo
      const copy = await d.client.duplicateDesign('builtin.sparky-peeks')
      const full = await d.client.design(copy.id)
      for (const group of Object.values(full.content.events)) {
        for (const v of group.variations) {
          if (p.layout) v.look.layout = p.layout
          if (p.title !== undefined) v.look.title = p.title
          if (p.body !== undefined) v.look.body = p.body
          if (p.media_size !== undefined) v.look.media_size = p.media_size
          if (p.text_width && p.text_width !== 'normal') v.look.text_width = p.text_width
          else delete v.look.text_width
          if (p.text_lines && p.text_lines !== 2) v.look.text_lines = p.text_lines
          else delete v.look.text_lines
          if (p.font_size !== undefined) v.look.font.size = p.font_size
          if (p.font_family !== undefined) v.look.font.family = p.font_family
          if (p.uppercase !== undefined) v.look.font.uppercase = p.uppercase
          if (p.text_anim !== undefined) v.look.anim.text = p.text_anim
          if (p.text_loop !== undefined) v.look.anim.text_loop = p.text_loop
          if (p.position !== undefined) {
            v.look.motion = { ...(v.look.motion ?? {}), position: p.position }
          }
        }
      }
      const saved = await d.client.saveDesign(full)
      if (p.viewer_name !== undefined) {
        d.engine.ingest(
          {
            type: 'follow',
            actor: {
              platform: 'twitch',
              id: 'e2e-viewer',
              login: 'viewer',
              display_name: p.viewer_name,
              roles: 0,
              color: null,
            },
          },
          'twitch',
          'test',
          { design: full },
        )
      } else {
        await d.client.testAlert({ kind, design_id: copy.id })
      }
      return { schema: saved.schema }
    },
    { p: patch, kind: evKind },
  )
}

async function settleTextEntrance(page: Page) {
  await page.waitForFunction(
    () => !!document.querySelector('.fc-design-host')?.shadowRoot?.querySelector('.fa-title .ch'),
  )
  await page.evaluate(async () => {
    await document.fonts.ready
    const root = document.querySelector('.fc-design-host')?.shadowRoot
    const chAnims = Array.from(root?.querySelectorAll('.fa-title .ch') ?? []).flatMap((el) =>
      el.getAnimations(),
    )
    const finite = chAnims.filter((a) => a.effect?.getTiming().iterations === 1)
    await Promise.all(finite.map((a) => a.finished.catch(() => undefined)))
  })
}

async function measureAlertBox(page: Page) {
  await page.waitForFunction(
    () => !!document.querySelector('.fc-design-host')?.shadowRoot?.querySelector('.fa-title'),
  )
  await page.evaluate(() => document.fonts.ready)
  // Let initial frames & font refit settle cleanly.
  await page.waitForTimeout(250)
  return page.evaluate(() => {
    const host = document.querySelector('.fc-design-host')!
    const root = host.shadowRoot!
    const card = root.querySelector<HTMLElement>('.fa')!
    const textBox = root.querySelector<HTMLElement>('.fa-text')!
    const title = root.querySelector<HTMLElement>('.fa-title')!
    const nameEls = Array.from(root.querySelectorAll<HTMLElement>('[data-name="1"]'))
    const charEls = Array.from(root.querySelectorAll<HTMLElement>('.fa-title .ch'))
    const titleRect = title.getBoundingClientRect()
    const textRect = textBox.getBoundingClientRect()
    const fontSize = parseFloat(getComputedStyle(title).fontSize)
    const band = Math.max(4, fontSize * 0.45)
    const lineTops: number[] = []
    for (const ch of charEls) {
      if (ch.offsetWidth === 0 && ch.offsetHeight === 0) continue
      const top = ch.offsetTop
      if (!lineTops.some((t) => Math.abs(t - top) < band)) lineTops.push(top)
    }
    const lineHeight = parseFloat(getComputedStyle(title).lineHeight || '') || fontSize * 1.2
    const pl = parseFloat(getComputedStyle(textBox).paddingLeft || '0') || 0
    const pr = parseFloat(getComputedStyle(textBox).paddingRight || '0') || 0
    const contentW = textBox.clientWidth - pl - pr
    const nameCharEls = Array.from(root.querySelectorAll<HTMLElement>('[data-name="1"] .ch'))
    const stageRect = root.querySelector<HTMLElement>('.fa-stage')!.getBoundingClientRect()
    return {
      tw: card.style.getPropertyValue('--tw'),
      tfs: card.style.getPropertyValue('--tfs'),
      fontSize,
      textBoxW: textRect.width,
      contentW,
      titleRightOverflow: titleRect.right - textRect.right,
      lineCount: lineTops.length,
      brCount: title.querySelectorAll('br').length,
      wrapName: title.dataset.wrapName ?? null,
      titleText: title.textContent ?? '',
      nameCount: nameEls.length,
      nameTexts: nameEls.map((e) => e.textContent ?? ''),
      nameMaxScrollW: nameEls.reduce((m, e) => {
        const chs = Array.from(e.querySelectorAll<HTMLElement>('.ch'))
        if (!chs.length) return Math.max(m, e.scrollWidth)
        const cs = getComputedStyle(chs[0]!)
        const padL = parseFloat(cs.paddingLeft || '0') || 0
        const padR = parseFloat(cs.paddingRight || '0') || 0
        let minL = Infinity
        let maxR = -Infinity
        for (const c of chs) {
          if (c.offsetWidth === 0 && c.offsetHeight === 0) continue
          minL = Math.min(minL, c.offsetLeft + padL)
          maxR = Math.max(maxR, c.offsetLeft + c.offsetWidth - padR)
        }
        return Math.max(m, maxR > minL ? maxR - minL : 0)
      }, 0),
      nameSingleLineAll: nameEls.every((e) => e.offsetHeight <= lineHeight * 1.5),
      nameCharsVisibleInBox: nameCharEls.every((e) => {
        const rg = document.createRange()
        rg.selectNodeContents(e)
        const r = rg.getBoundingClientRect()
        return (
          r.left >= textRect.left - 2 &&
          r.right <= textRect.right + 2 &&
          r.bottom <= textRect.bottom + 2 &&
          r.bottom <= stageRect.bottom + 2
        )
      }),
      allCharsVisible: charEls.every((e) => parseFloat(getComputedStyle(e).opacity) > 0.9),
      allCharsHalo: charEls.every((e) => e.classList.contains('fa-halo')),
    }
  })
}

test.describe('Alert text_width & text_lines in real browsers', () => {
  test('Narrow < Normal < Wide constrains rendered .fa-text box widths', async ({ page }) => {
    const title =
      '{name} tipped {amount} for an incredible ranked comeback with everyone cheering tonight!'
    await open(page)
    const nSave = await playCustomAlert(page, { title, text_width: 'narrow' })
    expect(nSave.schema).toBe(5)
    const narrow = await measureAlertBox(page)

    await open(page)
    const mSave = await playCustomAlert(page, { title, text_width: 'normal' })
    expect(mSave.schema).toBe(4)
    const normal = await measureAlertBox(page)

    await open(page)
    const wSave = await playCustomAlert(page, { title, text_width: 'wide' })
    expect(wSave.schema).toBe(5)
    const wide = await measureAlertBox(page)

    expect(narrow.tw).toBe('420px')
    expect(normal.tw).toBe('760px')
    expect(wide.tw).toBe('796px')
    expect(narrow.textBoxW).toBeLessThan(normal.textBoxW)
    expect(normal.textBoxW).toBeLessThan(wide.textBoxW)
  })

  test('auto-shrinks before clamping to 1, 2, or 3 lines and keeps {name} unbroken', async ({
    page,
  }) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(String(e)))

    const title =
      '{name} just tipped {amount} and left a super long celebratory note for everyone watching live tonight!'
    await open(page)
    await playCustomAlert(page, { title, text_width: 'narrow', text_lines: 1, font_size: 58 })
    const one = await measureAlertBox(page)
    expect(one.lineCount).toBe(1)
    expect(one.fontSize).toBeLessThan(58)
    expect(one.titleText).toContain('…')
    expect(one.nameCount).toBeGreaterThan(0)
    expect(one.nameSingleLineAll).toBe(true)
    expect(one.nameTexts.join(' ')).toBe('Asha')
    expect(one.titleRightOverflow).toBeLessThanOrEqual(2)

    await open(page)
    await playCustomAlert(page, { title, text_width: 'narrow', text_lines: 3, font_size: 58 })
    const three = await measureAlertBox(page)
    expect(three.lineCount).toBeLessThanOrEqual(3)
    expect(three.lineCount).toBeGreaterThan(one.lineCount)
    expect(three.nameSingleLineAll).toBe(true)
    expect(errors).toEqual([])
  })

  test('renders emoji ZWJ, Japanese, Hindi, and Arabic scripts cleanly within line limits', async ({
    page,
  }) => {
    for (const sampleTitle of [
      '{name} 🎉🔥🚀✨🎊🙌💯🏆🎁🥳 cheers live right now!',
      '{name}さんがスーパーチャットで長い応援メッセージを送ってくれましたありがとう！',
      '{name} लाइव स्ट्रीम में जुड़ने और शानदार सुपरचैट भेजने के लिए दिल से धन्यवाद',
      '{name} شكرا جزيلا لدعمك الرائع والمتواصل في البث المباشر اليوم',
    ]) {
      await open(page)
      await playCustomAlert(page, {
        title: sampleTitle,
        text_width: 'narrow',
        text_lines: 2,
        font_size: 52,
      })
      const m = await measureAlertBox(page)
      expect(m.lineCount).toBeLessThanOrEqual(2)
      expect(m.nameSingleLineAll).toBe(true)
      expect(m.titleText).toContain('Asha')
      expect(m.titleRightOverflow).toBeLessThanOrEqual(4)
    }
  })

  test('shrinks wide long names past 18px cap, fits multi-word names, and wraps ultra-wide names at 10px without cutting (regressions #2 & #4)', async ({
    page,
  }) => {
    // 72px Press Start 2P long single-word name in narrow box must shrink >18px until scrollWidth fits
    await open(page)
    await playCustomAlert(page, {
      title: '{name}',
      viewer_name: 'TheLegendaryChaiDrinker_9000xX',
      text_width: 'narrow',
      text_lines: 1,
      font_size: 72,
      font_family: 'Press Start 2P',
    })
    const longSingle = await measureAlertBox(page)
    expect(longSingle.fontSize).toBeLessThan(54)
    expect(longSingle.nameMaxScrollW).toBeLessThanOrEqual(longSingle.contentW + 2)
    expect(longSingle.titleText).toBe('TheLegendaryChaiDrinker_9000xX')
    expect(longSingle.titleRightOverflow).toBeLessThanOrEqual(2)

    // Multi-word viewer name with text_lines: 1 shrinks below 34px until it fits on 1 line
    await open(page)
    await playCustomAlert(page, {
      title: '{name} cheered!',
      viewer_name: 'Sir Chai Drinker The Legendary',
      text_width: 'narrow',
      text_lines: 1,
      font_size: 56,
    })
    const multiWord = await measureAlertBox(page)
    expect(multiWord.lineCount).toBe(1)
    expect(multiWord.fontSize).toBeLessThan(34)
    expect(multiWord.titleText).toContain('Sir Chai Drinker The Legendary')

    // Left narrow layout + large image (400px): name wider than box at 10px wraps by characters, never truncated
    await open(page)
    await playCustomAlert(page, {
      layout: 'left',
      media_size: 400,
      title: '{name} tipped!',
      viewer_name: 'TheLegendaryChaiDrinker_9000xX_StreamHero',
      text_width: 'narrow',
      text_lines: 1,
      font_size: 56,
    })
    await settleTextEntrance(page)
    const ultraNarrow = await measureAlertBox(page)
    expect(ultraNarrow.fontSize).toBe(10)
    expect(ultraNarrow.wrapName).toBe('1')
    expect(ultraNarrow.titleText).toContain('TheLegendaryChaiDrinker_9000xX_StreamHero')
    expect(ultraNarrow.titleRightOverflow).toBeLessThanOrEqual(2)
    expect(ultraNarrow.nameCharsVisibleInBox).toBe(true)
  })

  test('preserves explicit newlines, constrains intra-word wraps, and keeps Wide > Normal in corners (regressions #5, #9 & #10)', async ({
    page,
  }) => {
    await open(page)
    await playCustomAlert(page, {
      title: '{name}\nfollowed!',
      text_width: 'normal',
      text_lines: 2,
    })
    const nl = await measureAlertBox(page)
    expect(nl.lineCount).toBe(2)
    expect(nl.brCount).toBe(1)
    expect(nl.titleText).toBe('Ashafollowed!')

    // Long non-name word wraps internally across lines and countRenderedLines counts .ch bands accurately
    await open(page)
    await playCustomAlert(page, {
      title: 'https://example.com/super-long-unspaced-url-segment-for-testing',
      text_width: 'narrow',
      text_lines: 1,
      font_size: 52,
    })
    const urlWrap = await measureAlertBox(page)
    expect(urlWrap.lineCount).toBe(1)
    expect(urlWrap.fontSize).toBeLessThan(24)

    // Corner spot `tl` on built-in character alert: Wide must differ from Normal
    const cornerTitle =
      '{name} tipped {amount} for an incredible ranked comeback with everyone cheering live!'
    await open(page)
    await playCustomAlert(page, { title: cornerTitle, position: 'tl', text_width: 'normal' })
    const cNormal = await measureAlertBox(page)

    await open(page)
    await playCustomAlert(page, { title: cornerTitle, position: 'tl', text_width: 'wide' })
    const cWide = await measureAlertBox(page)
    expect(cNormal.tw).toBe('672px')
    expect(cWide.tw).toBe('736px')
    expect(cWide.textBoxW).toBeGreaterThan(cNormal.textBoxW)
  })

  test('refits headline and re-syncs text animations when delayed webfonts finish loading (regression #6)', async ({
    page,
  }) => {
    // Delay Oswald (condensed font) on initial load, then verify it matches cached Oswald result
    let delayedOnce = false
    await page.route('**/oswald*.woff2', async (route) => {
      if (!delayedOnce) {
        delayedOnce = true
        await new Promise((r) => setTimeout(r, 250))
      }
      await route.continue()
    })
    const condensedTitle = '{name} dropped a super mega hype gift!'
    await open(page)
    await playCustomAlert(page, {
      title: condensedTitle,
      text_width: 'narrow',
      text_lines: 1,
      font_size: 40,
      font_family: 'Oswald',
    })
    const oswaldDelayed = await measureAlertBox(page)

    await page.unroute('**/oswald*.woff2')
    await open(page)
    await playCustomAlert(page, {
      title: condensedTitle,
      text_width: 'narrow',
      text_lines: 1,
      font_size: 40,
      font_family: 'Oswald',
    })
    const oswaldCached = await measureAlertBox(page)
    expect(oswaldDelayed.titleText).toBe(oswaldCached.titleText)
    expect(Math.abs(oswaldDelayed.fontSize - oswaldCached.fontSize)).toBeLessThanOrEqual(1)

    // Delay Press Start 2P (wide font) with fade_up + halo: ellipsis & chars stay visible with halo
    await page.route('**/press-start-2p*.woff2', async (route) => {
      await new Promise((r) => setTimeout(r, 200))
      await route.continue()
    })
    await open(page)
    await playCustomAlert(page, {
      title:
        '{name} just dropped an enormous celebratory message for everyone watching live tonight!',
      text_width: 'narrow',
      text_lines: 1,
      font_size: 40,
      font_family: 'Press Start 2P',
      text_anim: 'fade_up',
      text_loop: 'halo',
    })
    await page.waitForTimeout(1800)
    const ps = await measureAlertBox(page)
    expect(ps.lineCount).toBe(1)
    expect(ps.titleText).toContain('…')
    expect(ps.allCharsVisible).toBe(true)
    expect(ps.allCharsHalo).toBe(true)
  })
})
