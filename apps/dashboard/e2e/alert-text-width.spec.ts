// Item #64 Alert Editor Text width + Lines controls & live preview parity (Chromium + WebKit + 375px).
import { expect, test, type Page } from '@playwright/test'
import { demo, open } from './helpers'

const stageSel = '[aria-label$="alert preview"]'

async function inspectPreview(page: Page) {
  return page.evaluate((sel) => {
    const f = document.querySelector(sel)
    const root = Array.from(f?.querySelectorAll('*') ?? [])
      .map((e) => e.shadowRoot)
      .find((r) => r?.querySelector('.fa'))
    if (!root) return null
    const card = root.querySelector<HTMLElement>('.fa')!
    const textBox = root.querySelector<HTMLElement>('.fa-text')!
    const title = root.querySelector<HTMLElement>('.fa-title')!
    const nameEls = Array.from(root.querySelectorAll<HTMLElement>('[data-name="1"]'))
    const charEls = Array.from(root.querySelectorAll<HTMLElement>('.fa-title .ch'))
    const fontSize = parseFloat(getComputedStyle(title).fontSize)
    const lineHeight = parseFloat(getComputedStyle(title).lineHeight || '') || fontSize * 1.2
    const band = Math.max(4, fontSize * 0.45)
    const tops: number[] = []
    for (const ch of charEls) {
      if (ch.offsetWidth === 0 && ch.offsetHeight === 0) continue
      const top = ch.offsetTop
      if (!tops.some((t) => Math.abs(t - top) < band)) tops.push(top)
    }
    return {
      tw: card.style.getPropertyValue('--tw'),
      tfs: card.style.getPropertyValue('--tfs'),
      fontSize,
      textBoxWidth: textBox.getBoundingClientRect().width,
      lineCount: tops.length,
      titleText: title.textContent ?? '',
      nameSingleLine: nameEls.every((e) => e.offsetHeight <= lineHeight * 1.5),
      nameText: nameEls.map((e) => e.textContent ?? '').join(' '),
    }
  }, stageSel)
}

const textWidthGroup = (page: Page) => page.getByRole('radiogroup', { name: 'Text width' })
const linesGroup = (page: Page) => page.getByRole('radiogroup', { name: 'Lines' })

async function pickRadio(group: ReturnType<Page['getByRole']>, label: string) {
  await group
    .locator('label')
    .filter({ hasText: new RegExp(`^${label}$`) })
    .click()
}

async function expectChecked(group: ReturnType<Page['getByRole']>, label: string) {
  await expect(
    group
      .locator('label')
      .filter({ hasText: new RegExp(`^${label}$`) })
      .locator('input[type="radio"]'),
  ).toBeChecked()
}

test.describe('Alert editor Text width & Lines', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('shows Normal & 2 default, (i) tip, live preview shrink/clamp, Undo/Redo, Reset, Discard & Save/Apply omission', async ({
    page,
  }) => {
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'Text' }).click()

    const wGroup = textWidthGroup(page)
    const lGroup = linesGroup(page)
    await expect(wGroup).toBeVisible()
    await expect(lGroup).toBeVisible()
    await expectChecked(wGroup, 'Normal')
    await expectChecked(lGroup, '2')

    // (i) tip opens and explains width, lines, and keeping viewer names whole.
    await page.getByRole('button', { name: 'About text width and lines' }).click()
    await expect(page.getByText(/keeping viewer names whole/i)).toBeVisible()
    await page.keyboard.press('Escape')

    // Long headline + Narrow + 1 line updates live preview via overlays renderer.
    await page
      .getByRole('textbox', { name: 'Headline' })
      .fill(
        '{name} just dropped a massive celebratory follow message for the whole stream tonight!',
      )
    await pickRadio(wGroup, 'Narrow')
    await expectChecked(wGroup, 'Narrow')
    await expect.poll(async () => (await inspectPreview(page))?.tw).toBe('420px')

    await pickRadio(lGroup, '1')
    await expectChecked(lGroup, '1')
    await expect.poll(async () => (await inspectPreview(page))?.lineCount).toBe(1)
    const narrowed = await inspectPreview(page)
    expect(narrowed?.tfs).not.toBe('')
    expect(narrowed?.titleText).toContain('…')
    expect(narrowed?.nameSingleLine).toBe(true)
    expect(narrowed?.nameText.length).toBeGreaterThan(0)

    // Wide expands box width and opens lines up to 3.
    await pickRadio(wGroup, 'Wide')
    await expect.poll(async () => (await inspectPreview(page))?.tw).toBe('796px')
    await pickRadio(lGroup, '3')
    await expect.poll(async () => (await inspectPreview(page))?.lineCount).toBeLessThanOrEqual(3)

    // Undo / Redo restore exact states — including Cmd/Ctrl+Z while focus remains on the radio (#13).
    await pickRadio(wGroup, 'Normal')
    await expectChecked(wGroup, 'Normal')
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z')
    await expectChecked(wGroup, 'Wide')

    const actions = page.getByTestId('alerts-header-actions')
    const undo = actions.getByRole('button', { name: 'Undo' })
    const redo = actions.getByRole('button', { name: 'Redo' })
    await undo.click()
    await expectChecked(lGroup, '1')
    await undo.click()
    await expectChecked(wGroup, 'Narrow')
    await redo.click()
    await expectChecked(wGroup, 'Wide')

    // Header Reset restores default Normal & 2 (and header button disables again at default).
    const reset = actions.getByRole('button', { name: 'Reset to default' })
    await expect(reset).toBeEnabled()
    await reset.click()
    await expectChecked(wGroup, 'Normal')
    await expectChecked(lGroup, '2')
    await expect(reset).toBeDisabled()
    await expect.poll(async () => (await inspectPreview(page))?.tw).toBe('760px')

    // Undo after Reset brings edits back.
    await undo.click()
    await expectChecked(wGroup, 'Wide')
    await expect(reset).toBeEnabled()

    // Discard drops unsaved edits.
    await actions.getByRole('button', { name: 'Discard' }).click()
    await expectChecked(wGroup, 'Normal')
    await expectChecked(lGroup, '2')

    // Save with Narrow keeps text_width='narrow' (schema 5) and omits default text_lines.
    await pickRadio(wGroup, 'Narrow')
    await actions.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()

    const savedNarrow = await demo<{
      schema: number
      hasWidth: boolean
      textWidth?: string
      hasLines: boolean
    }>(
      page,
      `((d) => {
        const mine = d.designs.all().find((x) => !x.built_in && x.kind === 'alert');
        const look = mine.content.events.follow.variations[0].look;
        return {
          schema: mine.schema,
          hasWidth: 'text_width' in look,
          textWidth: look.text_width,
          hasLines: 'text_lines' in look,
        };
      })`,
    )
    expect(savedNarrow).toEqual({
      schema: 5,
      hasWidth: true,
      textWidth: 'narrow',
      hasLines: false,
    })

    // Switching back to Normal and hitting Apply strips defaults on wire/save and drops schema back to 4.
    await page.getByRole('tab', { name: 'Text' }).click()
    await pickRadio(wGroup, 'Normal')
    await expectChecked(wGroup, 'Normal')
    await actions.getByRole('button', { name: 'Apply', exact: true }).click()
    await expect(actions.getByRole('button', { name: 'Applied', exact: true })).toBeDisabled()

    const savedDefault = await demo<{
      schema: number
      hasWidth: boolean
      hasLines: boolean
    }>(
      page,
      `((d) => {
        const mine = d.designs.all().find((x) => !x.built_in && x.kind === 'alert');
        const look = mine.content.events.follow.variations[0].look;
        return {
          schema: mine.schema,
          hasWidth: 'text_width' in look,
          hasLines: 'text_lines' in look,
        };
      })`,
    )
    expect(savedDefault).toEqual({ schema: 4, hasWidth: false, hasLines: false })
  })

  test('editor preview refits after delayed font finishes loading (regression #6)', async ({
    page,
  }) => {
    let releaseFont!: () => void
    const fontGate = new Promise<void>((r) => (releaseFont = r))
    await page.route('**/press-start-2p*.woff2', async (route) => {
      await fontGate
      await route.continue()
    })
    await open(page, 'alerts/follow')
    await page.getByRole('tab', { name: 'Text' }).click()
    await page
      .getByRole('textbox', { name: 'Headline' })
      .fill('{name} dropped a super mega hype gift!')
    await pickRadio(textWidthGroup(page), 'Narrow')
    await pickRadio(linesGroup(page), '1')
    await page.getByTestId('font-styles').getByRole('button', { name: 'Pixel' }).click()
    await page
      .getByTestId('font-tiles')
      .getByRole('button', { name: /Press Start 2P/ })
      .click()

    // While Press Start 2P is still blocked, preview fits using the narrower fallback font.
    await expect.poll(async () => (await inspectPreview(page))?.lineCount).toBe(1)
    const beforeFont = await inspectPreview(page)
    expect(beforeFont).toBeTruthy()

    // Release Press Start 2P: DesignAlert refits automatically once the wide pixel face loads.
    releaseFont()
    await page.evaluate(() => document.fonts.ready)
    await expect
      .poll(async () => {
        const cur = await inspectPreview(page)
        return (
          cur && (cur.fontSize < beforeFont!.fontSize || cur.titleText !== beforeFont!.titleText)
        )
      })
      .toBe(true)
    const afterFont = await inspectPreview(page)
    expect(afterFont!.lineCount).toBe(1)
  })

  test.describe('mobile 375px layout', () => {
    test.use({ viewport: { width: 375, height: 812 } })

    test('controls, (i) tip, and live preview stay inside 375px with zero horizontal overflow', async ({
      page,
    }) => {
      await open(page, 'alerts/follow')
      await page.getByRole('tab', { name: 'Text' }).click()
      const wGroup = textWidthGroup(page)
      const lGroup = linesGroup(page)
      await expect(wGroup).toBeVisible()
      await expect(lGroup).toBeVisible()

      await pickRadio(wGroup, 'Narrow')
      await pickRadio(lGroup, '1')
      await page.getByRole('button', { name: 'About text width and lines' }).click()
      await expect(page.getByText(/keeping viewer names whole/i)).toBeVisible()
      await page.keyboard.press('Escape')

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
    })
  })
})
