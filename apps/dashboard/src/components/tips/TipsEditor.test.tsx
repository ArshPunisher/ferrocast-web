import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import {
  button,
  click,
  field,
  mountDemo,
  pageText,
  type,
  waitFor,
  type Mounted,
} from '../../lib/test-harness'
import { Tips } from '../../screens/Tips'

let m: Mounted | null = null

function mockMatchMedia(desktopWide: boolean) {
  window.matchMedia = ((query: string) => {
    const matches = query.includes('min-width: 901px')
      ? desktopWide
      : query.includes('max-width: 760px')
        ? !desktopWide
        : false
    return {
      matches,
      media: query,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
      dispatchEvent: () => false,
      onchange: null,
    }
  }) as typeof window.matchMedia
}

beforeEach(() => {
  mockMatchMedia(true)
})

afterEach(async () => {
  await m?.unmount()
  m = null
})

describe('Tips editor (Design B)', () => {
  it('renders faithful public tip page preview and switches inspector panels when zones are clicked', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'tip preview')

    const preview = m.host.querySelector('[data-testid="tip-preview"]')!
    expect(preview.textContent).toContain('NovaPlays')
    expect(preview.textContent).toContain('Support NovaPlays')
    expect(preview.textContent).toContain('UPI or card')
    expect(preview.textContent).toContain('Paid straight to NovaPlays.')
    expect(preview.textContent).toContain('Tip page by Ferrocast')
    expect(preview.textContent).toContain('Add a goal')
    // No orange zone tags on the preview.
    expect(preview.querySelector('.pv-zone-tag')).toBeNull()

    // Image edit slots wrap avatar and banner controls.
    expect(preview.querySelector('[data-testid="slot-banner"]')).not.toBeNull()
    expect(preview.querySelector('[data-testid="slot-avatar"]')).not.toBeNull()

    // Default active panel on desktop is Profile.
    expect(m.host.querySelector('#tip-page')!.className).not.toContain('hidden')
    expect(m.host.querySelector('#tip-providers')!.className).toContain('hidden')

    // Clicking the Support zone opens Ways to pay.
    await click(preview.querySelector('[data-edit="pay"]'))
    expect(m.host.querySelector('#tip-providers')!.className).not.toContain('hidden')
    expect(m.host.querySelector('#tip-page')!.className).toContain('hidden')

    // Clicking the Goal zone opens Goal.
    await click(preview.querySelector('[data-edit="goal"]'))
    expect(m.host.querySelector('#tip-goal')!.className).not.toContain('hidden')

    // Clicking the page link pill text opens Your own address.
    const pillBtn = m.host.querySelector('[data-testid="page-link-pill"] button')
    await click(pillBtn)
    expect(m.host.querySelector('#tip-domain')!.className).not.toContain('hidden')

    // Clicking About zone returns to Profile and focuses the About textarea.
    await click(preview.querySelector('[data-edit="about"]'))
    expect(m.host.querySelector('#tip-page')!.className).not.toContain('hidden')
    await waitFor(
      () => document.activeElement === m!.host.querySelector('textarea[name="message"]'),
      'about textarea focus',
    )
  })

  it('toggles preview width between Phone and Desktop', async () => {
    m = await mountDemo(<Tips />)
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'preview')

    const figure = m.host.querySelector('figure')!
    expect(figure.className).toContain('max-w-[920px]')

    await click(button(m.host, 'Phone'))
    expect(figure.className).toContain('max-w-[390px]')

    await click(button(m.host, 'Desktop'))
    expect(figure.className).toContain('max-w-[920px]')
  })

  it('blocks non-profile zones before a tip page is created', async () => {
    m = await mountDemo(<Tips />, { tips: 'empty', pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'preview')

    const preview = m.host.querySelector('[data-testid="tip-preview"]')!
    expect(preview.textContent).toContain('Not live yet')
    expect(preview.textContent).not.toContain('Add a goal')
    expect(preview.querySelector('[data-edit="pay"]')?.getAttribute('role')).toBeNull()
    expect(preview.querySelector('[data-edit="goal"]')).toBeNull()

    await click(preview.querySelector('[data-edit="pay"]'))
    expect(m.host.querySelector('#tip-page')!.className).not.toContain('hidden')
    expect(m.host.querySelector('#tip-providers')!.className).toContain('hidden')
  })

  it('LookDock edits presets and swatch colours via popover with contrast warning, Save and Reset', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('#tip-brand button'), 'look dock')
    const dock = m.host.querySelector('#tip-brand')!

    // Click Night preset -> unsaved Save and Reset buttons appear.
    await click(button(dock, 'Night'))
    expect(button(dock, 'Save')).not.toBeNull()
    expect(button(dock, 'Reset')).not.toBeNull()

    // Reset reverts unsaved preset changes.
    await click(button(dock, 'Reset'))
    expect(button(dock, 'Save')).toBeNull()

    // Open Background swatch popover and set a dark colour, then open Text and set low-contrast grey.
    await click(button(dock, 'Background'))
    await waitFor(() => !!document.querySelector('[aria-label="Background colour"]'), 'bg popover')
    await type(field(document.body, 'Background'), '#202020')

    await click(button(dock, 'Text'))
    await waitFor(() => !!document.querySelector('[aria-label="Text colour"]'), 'text popover')
    await type(field(document.body, 'Text'), '#555555')
    await waitFor(
      () => !!document.querySelector('[data-testid="contrast-note"]'),
      'contrast warning',
    )
    expect(document.querySelector('[data-testid="contrast-note"]')!.textContent).toMatch(
      /Text adjusts to/,
    )

    // Invalid hex reports validation error.
    await type(field(document.body, 'Text'), '#zz')
    expect(document.body.textContent).toContain('Use a hex colour like #3461F5.')

    // Valid high-contrast hex clears error and saves cleanly.
    await type(field(document.body, 'Text'), '#F5F5F5')
    await click(button(dock, 'Save'))
    await waitFor(() => !!button(dock, 'Default colours'), 'reset to default')
    expect(m.host.querySelector('figcaption')!.textContent).toBe(
      'Your public page, in your colours.',
    )

    // Clicking Default colours resets back to default branding.
    await click(button(dock, 'Default colours'))
    await waitFor(() => !button(dock, 'Default colours'), 'back to default')
    expect(m.host.querySelector('figcaption')!.textContent).toBe(
      'Your public page. No ads, trackers or branding.',
    )
  })

  it('shows calm Pro lock in LookDock when Pro is on sale, and hides Goal slot', async () => {
    m = await mountDemo(<Tips />, { pro: { salesOpen: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('#tip-brand [data-testid="pro-line"]'), 'pro line')
    expect(m.host.querySelector('#tip-brand')!.textContent).toContain(
      'Runs on Ferrocast’s servers, part of Pro.',
    )
    expect(m.host.querySelector('[data-testid="tip-preview"]')!.textContent).not.toContain(
      'Add a goal',
    )
  })

  it('hides all Pro extras in cloud mode', async () => {
    m = await mountDemo(<Tips />, { cloudMode: 'on', pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'preview')
    await act(async () => {
      await new Promise((r) => setTimeout(r, 40))
    })
    expect(m.host.querySelector('#tip-brand')).toBeNull()
    expect(m.host.querySelector('#tip-goal')).toBeNull()
    expect(m.host.querySelector('#tip-domain')).toBeNull()
    expect(m.host.querySelector('[data-testid="slot-banner"]')).toBeNull()
    expect(m.host.querySelector('[data-testid="slot-avatar"]')).toBeNull()
    expect(pageText()).not.toContain('Chat command')
  })

  it('mobile/tablet bottom sheet closes on Escape and scrim tap', async () => {
    mockMatchMedia(false)
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'preview')

    const ws = m.host.querySelector('.fc-tips-workspace')!
    const aside = ws.querySelector('aside')!
    expect(ws.getAttribute('data-inspector-open')).toBe('false')
    expect(aside.hasAttribute('inert')).toBe(true)

    // Tap Support zone -> bottom sheet opens.
    await click(m.host.querySelector('[data-edit="pay"]')!)
    expect(ws.getAttribute('data-inspector-open')).toBe('true')
    expect(aside.hasAttribute('inert')).toBe(false)

    // Escape closes bottom sheet.
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(ws.getAttribute('data-inspector-open')).toBe('false')
    expect(aside.hasAttribute('inert')).toBe(true)

    // Reopen and tap outside (the backdrop); the sheet has no close button.
    await click(m.host.querySelector('[data-edit="profile"]')!)
    expect(ws.getAttribute('data-inspector-open')).toBe('true')
    expect(button(m.host, 'Close panel')?.className).toContain('sr-only')
    await click(m.host.querySelector('.fc-tips-scrim')!)
    expect(ws.getAttribute('data-inspector-open')).toBe('false')
  })

  it('reopens Profile panel if profile save fails after switching panels', async () => {
    m = await mountDemo(<Tips />, { pro: { active: true, features: true } })
    await waitFor(() => !!m!.host.querySelector('[data-testid="tip-preview"]'), 'preview')

    // Reject saveTips while slow so user can switch to Ways to pay before it fails.
    let fail!: () => void
    m.client.saveTips = () =>
      new Promise((_, reject) => (fail = () => reject(new Error('Handle is taken.'))))

    await type(field(m.host, 'Name viewers see'), 'NovaPlays Updated')
    await click(button(m.host.querySelector('#tip-page')!, 'Save changes'))
    await click(m.host.querySelector('[data-edit="pay"]')!)
    expect(m.host.querySelector('#tip-page')!.className).toContain('hidden')

    fail()
    await waitFor(() => !m!.host.querySelector('#tip-page')!.className.includes('hidden'), 'reopen')
    expect(m.host.querySelector('#tip-page')!.textContent).toContain('Something went wrong.')
  })
})
