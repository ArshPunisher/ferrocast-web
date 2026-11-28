import { expect, test, type Locator, type Page } from '@playwright/test'
import { mountMockStudio } from './studio-mock'

// The source drawer's Filters tab: an opened filter keeps its look (a visible slider track with
// the knob at the value, and a compact number box), and the drawer's click rules (outside clicks
// leave it open, blank space folds the opened filter). Mocked Studio engine, desktop and phone.

const num = (key: string, label: string, min: number, max: number, extra = {}) => ({
  key,
  label,
  kind: 'int',
  help: '',
  visible: true,
  enabled: true,
  min,
  max,
  step: 1,
  slider: true,
  suffix: ' px',
  choices: [],
  values: [],
  group: [],
  ...extra,
})

const BORDER = {
  filters: [
    { name: 'Border', kind: 'ferrocast_border', enabled: true },
    { name: 'Round', kind: 'ferrocast_rounded_corners', enabled: true },
  ],
  filterOptions: {
    Border: [
      num('width', 'Width', 0, 200),
      num('color', 'Colour', 0, 0, { kind: 'color_alpha', slider: false, suffix: '' }),
      num('radius', 'Radius', 0, 1000),
    ],
    Round: [num('radius', 'Radius', 0, 1000)],
  },
  filterSettings: {
    Border: { width: 100, color: 0xffff8800, radius: 500 },
    Round: { radius: 24 },
  },
}

const SIZES = [
  ['desktop 1280px', { width: 1280, height: 800 }],
  ['phone 375px', { width: 375, height: 812 }],
] as const

async function openFilters(page: Page, size: { width: number; height: number }, mock = BORDER) {
  await page.setViewportSize(size)
  const m = await mountMockStudio(page, mock)
  await page.goto('./#/studio/golive')
  if (size.width < 500) {
    await page
      .getByRole('radiogroup', { name: 'Panel' })
      .getByText('Sources', { exact: true })
      .click()
  }
  await page.getByRole('button', { name: 'Camera', exact: true }).click()
  await page.getByRole('button', { name: 'Settings of Camera' }).click()
  const drawer = page.getByRole('complementary', { name: 'Camera settings' })
  await expect(drawer).toBeVisible()
  await drawer.getByRole('tab', { name: 'Filters' }).click()
  return { drawer, m }
}

function filterRow(drawer: Locator, name: string) {
  return drawer
    .locator('[data-filter-row]')
    .filter({ has: drawer.page().getByTitle(name, { exact: true }) })
}

async function expandFilter(drawer: Locator, name: string) {
  const head = filterRow(drawer, name).locator('button[aria-expanded]')
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
  await expect(head).toHaveAttribute('aria-expanded', 'true')
}

async function shot(page: Page, name: string) {
  const dir = process.env.FC_SHOTS
  if (dir) await page.screenshot({ path: `${dir}/${name}.png` })
}

test.describe('filter slider and colour rows', () => {
  for (const [label, size] of SIZES) {
    test(`${label}: the slider has a track, its knob sits at the value, the number box is compact`, async ({
      page,
    }, info) => {
      const { drawer, m } = await openFilters(page, size)
      await expandFilter(drawer, 'Border')
      const slider = drawer.getByRole('slider', { name: 'Width' })
      await expect(slider).toBeVisible()
      await shot(page, `${info.project.name}-${size.width}-${process.env.FC_PHASE ?? 'run'}-border`)

      const box = (await slider.boundingBox())!
      const exact = drawer.getByRole('textbox', { name: 'Width, exact' })
      const number = (await exact.locator('..').boundingBox())!
      const row = (await slider.locator('xpath=ancestor::*[@data-row][1]').boundingBox())!
      // A visible track: wide enough to aim at, and the number box beside it stays small.
      expect(box.width).toBeGreaterThan(72)
      expect(number.width).toBeLessThanOrEqual(96)
      expect(number.width).toBeLessThan(row.width * 0.4)
      expect(number.x).toBeGreaterThanOrEqual(box.x + box.width - 1)
      // The fill of the track is where the value is (100 of 0-200 is half).
      const fill = await slider.evaluate((el) =>
        getComputedStyle(el as HTMLElement)
          .getPropertyValue('--fill')
          .trim(),
      )
      expect(fill).toBe('50%')
      // And the knob follows the track: a click a quarter in reads about a quarter of the range.
      await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2)
      await expect
        .poll(async () => Number(await slider.inputValue()), { timeout: 3000 })
        .toBeGreaterThan(120)
      expect(Number(await slider.inputValue())).toBeLessThan(180)
      expect(m.errors).toEqual([])
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      )
      expect(over).toBe(false)
    })

    test(`${label}: the colour row keeps its picker, swatches and a small hex box`, async ({
      page,
    }, info) => {
      const { drawer } = await openFilters(page, size)
      await expandFilter(drawer, 'Border')
      const picker = drawer.getByLabel('Colour', { exact: true })
      await expect(picker).toBeVisible()
      const row = (await picker.locator('xpath=ancestor::*[@data-row][1]').boundingBox())!
      const pick = (await picker.boundingBox())!
      expect(pick.width).toBeLessThanOrEqual(48)
      const hex = drawer.getByRole('textbox', { name: 'Colour, hex' })
      if (size.width > 420) {
        const h = (await hex.boundingBox())!
        expect(h.width).toBeLessThanOrEqual(96)
        expect(h.x + h.width).toBeLessThanOrEqual(row.x + row.width + 1)
      }
      await shot(page, `${info.project.name}-${size.width}-${process.env.FC_PHASE ?? 'run'}-colour`)
    })
  }
})

test.describe('source drawer clicks', () => {
  for (const [label, size] of SIZES) {
    test(`${label}: clicking outside leaves the drawer open; X and Escape close it`, async ({
      page,
    }) => {
      const { drawer, m } = await openFilters(page, size)
      // The page behind it (the title, the stage, a dock): none of it closes the drawer. (On a
      // phone it covers the whole page, so there is no outside to press.)
      if (size.width > 500) {
        await page.getByRole('heading', { name: 'Studio', level: 1 }).click()
        await expect(drawer).toBeVisible()
        await page.mouse.click(8, size.height / 2)
        await expect(drawer).toBeVisible()
        await page.mouse.click(600, 300)
        await expect(drawer).toBeVisible()
      }
      await drawer.getByRole('button', { name: 'Close' }).click()
      await expect(drawer).toBeHidden()
      // Escape closes it too.
      await page.getByRole('button', { name: 'Camera', exact: true }).click()
      await page.getByRole('button', { name: 'Settings of Camera' }).click()
      await expect(drawer).toBeVisible()
      await page.keyboard.press('Escape')
      await expect(drawer).toBeHidden()
      expect(m.errors).toEqual([])
    })

    test(`${label}: blank space folds the opened filter, its own area and controls do not`, async ({
      page,
    }) => {
      const { drawer } = await openFilters(page, size)
      const head = filterRow(drawer, 'Border').locator('button[aria-expanded]')
      await expandFilter(drawer, 'Border')
      const rowBox = (await filterRow(drawer, 'Border').boundingBox())!
      // Inside the opened filter: its own empty margin, a row's label, a slider drag that ends
      // out on blank space.
      await page.mouse.click(rowBox.x + 6, rowBox.y + rowBox.height - 20)
      await expect(head).toHaveAttribute('aria-expanded', 'true')
      await drawer.getByText('Width', { exact: true }).click()
      await expect(head).toHaveAttribute('aria-expanded', 'true')
      const slider = drawer.getByRole('slider', { name: 'Width' })
      const sb = (await slider.boundingBox())!
      const dBox = (await drawer.boundingBox())!
      await page.mouse.move(sb.x + sb.width / 2, sb.y + sb.height / 2)
      await page.mouse.down()
      await page.mouse.move(sb.x + sb.width / 2 + 10, sb.y + 4)
      await page.mouse.move(dBox.x + dBox.width / 2, dBox.y + dBox.height - 90)
      await page.mouse.up()
      await expect(head).toHaveAttribute('aria-expanded', 'true')
      // A control outside it (the other filter's name) opens that one instead of folding blank.
      // Blank space under the list folds it.
      const lastRow = (await filterRow(drawer, 'Round').boundingBox())!
      const blankY = lastRow.y + lastRow.height + 24
      expect(blankY).toBeLessThan(dBox.y + dBox.height - 70)
      await page.mouse.click(dBox.x + dBox.width / 2, blankY)
      await expect(head).toHaveAttribute('aria-expanded', 'false')
      await expect(drawer.getByRole('slider', { name: 'Width' })).toHaveCount(0)
      // The drawer's blank header space does the same.
      await head.click()
      await expect(head).toHaveAttribute('aria-expanded', 'true')
      const hb = (await drawer.getByRole('tablist').boundingBox())!
      await page.mouse.click(hb.x + hb.width - 12, hb.y + hb.height / 2)
      await expect(head).toHaveAttribute('aria-expanded', 'false')
    })

    test(`${label}: no "None yet." line when the source has no filters, Add a filter stays`, async ({
      page,
    }) => {
      const { drawer } = await openFilters(page, size, { ...BORDER, filters: [] })
      await expect(drawer.getByTestId('filter-scope')).toContainText(
        'Everywhere this source is used',
      )
      await expect(drawer.getByRole('button', { name: 'Add a filter' })).toBeVisible()
      await expect(drawer.getByText('None yet.')).toHaveCount(0)
      await expect(drawer.getByText('Filters on it')).toBeVisible()
    })
  }
})
