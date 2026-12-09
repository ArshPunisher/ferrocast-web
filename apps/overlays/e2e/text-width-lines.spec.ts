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
  uppercase?: boolean
}

type Demo = {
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
                text_width?: 'narrow' | 'normal' | 'wide'
                text_lines?: 1 | 2 | 3
                font: { size: number; uppercase: boolean }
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
          if (p.text_width && p.text_width !== 'normal') v.look.text_width = p.text_width
          else delete v.look.text_width
          if (p.text_lines && p.text_lines !== 2) v.look.text_lines = p.text_lines
          else delete v.look.text_lines
          if (p.font_size !== undefined) v.look.font.size = p.font_size
          if (p.uppercase !== undefined) v.look.font.uppercase = p.uppercase
        }
      }
      const saved = await d.client.saveDesign(full)
      await d.client.testAlert({ kind, design_id: copy.id })
      return { schema: saved.schema }
    },
    { p: patch, kind: evKind },
  )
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
    const lineEls = Array.from(root.querySelectorAll<HTMLElement>('.fa-title .w'))
    const titleRect = title.getBoundingClientRect()
    const textRect = textBox.getBoundingClientRect()
    const fontSize = parseFloat(getComputedStyle(title).fontSize)
    const band = Math.max(4, fontSize * 0.45)
    const lineTops: number[] = []
    for (const w of lineEls) {
      if (w.offsetWidth === 0 && w.offsetHeight === 0) continue
      const top = w.offsetTop
      if (!lineTops.some((t) => Math.abs(t - top) < band)) lineTops.push(top)
    }
    const lineHeight = parseFloat(getComputedStyle(title).lineHeight || '') || fontSize * 1.2
    return {
      tw: card.style.getPropertyValue('--tw'),
      tfs: card.style.getPropertyValue('--tfs'),
      fontSize,
      textBoxW: textRect.width,
      titleRightOverflow: titleRect.right - textRect.right,
      lineCount: lineTops.length,
      titleText: title.textContent ?? '',
      nameCount: nameEls.length,
      nameTexts: nameEls.map((e) => e.textContent ?? ''),
      nameSingleLineAll: nameEls.every((e) => e.offsetHeight <= lineHeight * 1.5),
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
})
