// Owner item 35 (6 Dec): the editor's header has three buttons. Save keeps my copy and does NOT
// change which design plays; Apply saves, then makes it the design alerts use; Discard drops
// unsaved edits. Applying an unsaved built-in saves a copy first.
import { expect, test, type Page } from '@playwright/test'
import { demo, open } from './helpers'

const live = (page: Page) => demo<string | null>(page, '(d) => d.designs.activeAlert()')
const mine = (page: Page) =>
  demo<string[]>(
    page,
    '(d) => d.designs.all().filter((x) => x.kind === "alert" && !x.built_in).map((x) => x.id)',
  )
const btn = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const edit = (page: Page) => page.getByRole('button', { name: 'Image left' }).click()

test.describe('Save, Apply and Discard', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('Save on a built-in makes my copy and leaves the live design alone', async ({ page }) => {
    await open(page, 'alerts')
    expect(await live(page)).toBeNull()
    await edit(page)
    await btn(page, 'Save').click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    expect(await mine(page)).toHaveLength(1)
    expect(await live(page)).toBeNull()
    await expect(page.getByText('Live: your alerts use this design')).toHaveCount(0)
    // The copy stays open, clean: Save has nothing left to save and Apply is ready.
    await expect(btn(page, 'Apply')).toBeEnabled()
  })

  test('Apply on an unsaved built-in saves a copy first, then plays it', async ({ page }) => {
    await open(page, 'alerts')
    await edit(page)
    await btn(page, 'Apply').click()
    await expect(page.getByText('Live: your alerts use this design')).toBeVisible()
    const copies = await mine(page)
    expect(copies).toHaveLength(1)
    expect(await live(page)).toBe(copies[0])
    // Applied is a disabled button until the next edit.
    await expect(btn(page, 'Applied')).toBeDisabled()
    await page.getByRole('button', { name: 'Image right' }).click()
    await expect(btn(page, 'Apply')).toBeEnabled()
    // Applying the edit saves it into the same copy (no second copy) and it stays live.
    await btn(page, 'Apply').click()
    await expect(btn(page, 'Applied')).toBeDisabled()
    expect(await mine(page)).toEqual(copies)
    expect(await live(page)).toBe(copies[0])
  })

  test('Save on the live design keeps it live; Save alone on a copy does not apply it', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await edit(page)
    await btn(page, 'Apply').click()
    await expect(btn(page, 'Applied')).toBeDisabled()
    await page.getByRole('button', { name: 'Image right' }).click()
    await btn(page, 'Save').click()
    await expect(page.getByText('Design saved.')).toBeVisible()
    expect(await live(page)).toBe((await mine(page))[0])
  })

  test('Discard drops the unsaved edits', async ({ page }) => {
    await open(page, 'alerts')
    await expect(btn(page, 'Discard')).toBeDisabled()
    await edit(page)
    await expect(page.getByRole('button', { name: 'Image left' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await btn(page, 'Discard').click()
    await expect(page.getByRole('button', { name: 'Image left' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    await expect(btn(page, 'Discard')).toBeDisabled()
    expect(await mine(page)).toHaveLength(0)
    expect(await live(page)).toBeNull()
  })

  test('a design opened from Designs shows the same editor and can be applied', async ({
    page,
  }) => {
    await open(page, 'alerts')
    await edit(page)
    await btn(page, 'Save').click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    const id = (await mine(page))[0]!
    await open(page, `designer/${id}`)
    await expect(page.getByLabel('Show alerts for')).toBeVisible()
    await expect(page.getByRole('tab', { name: 'Look' })).toBeVisible()
    await btn(page, 'Apply').click()
    await expect(page.getByText('Live: your alerts use this design')).toBeVisible()
    expect(await live(page)).toBe(id)
  })
  // Review #6a: a built-in opened from Designs has its address named; the copy then moved the
  // address through the unsaved-changes guard, which asked "Save your design first?" right after
  // the save that had just kept the edits.
  test('Save on a built-in opened from Designs does not ask to save again', async ({ page }) => {
    await open(page, 'designer/builtin.sparky-peeks')
    await edit(page)
    await btn(page, 'Save').click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    const id = (await mine(page))[0]!
    await expect(page).toHaveURL(new RegExp(`#/designer/${id}$`))
    await expect(page.getByRole('dialog', { name: 'Save your design first?' })).toHaveCount(0)
  })

  // Review #6b: Apply on a built-in saved the copy and opened it, which replaced the editor before
  // the Apply request was sent, so the new editor's Apply was clickable while it was in flight.
  test('Apply on an unsaved built-in keeps Apply busy until it has played', async ({ page }) => {
    // Only the "make it live" request is slow, so its in-flight state can be looked at.
    await open(page, 'alerts', 'autoplay=0&latency=1500&latency_path=active-alert')
    await edit(page)
    await btn(page, 'Apply').click()
    await expect(page.getByText(/Saved as .* your own copy/)).toBeVisible()
    // The Apply button shows it is working (a busy button) until the design is live.
    await expect(page.locator('button[aria-busy="true"]')).toHaveCount(1)
    await expect(page.getByText('Live: your alerts use this design')).toBeVisible()
    expect(await live(page)).toBe((await mine(page))[0])
  })
})
