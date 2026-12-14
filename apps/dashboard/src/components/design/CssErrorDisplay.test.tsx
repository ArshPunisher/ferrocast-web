import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { baseLook, newVariation, type AlertRule } from '@ferrocast/api'
import { CssSection } from './inspector'
import { CustomCodeSection } from './CustomCodeSection'

let root: Root | null = null

describe('Designer CSS error display (CssSection + CustomCodeSection)', () => {
  beforeEach(() => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  })

  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  })

  it('shows canonical CSS error cleanly in CssSection and clears it on valid/canonical CSS', async () => {
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const look = baseLook({ css: 'a{/* unclosed' })
    await act(async () =>
      root!.render(
        <CssSection
          look={look}
          set={vi.fn()}
          advanced
          ev="follow"
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )

    const err = host.querySelector('[role="alert"]')
    expect(err?.textContent).toBe(
      "Custom CSS can't contain unclosed comments (/*) or trailing backslashes. Remove them and try again.",
    )

    const plainLook = baseLook({ css: '/* ok */.bullet::before{content:"\\2022"}' })
    await act(async () =>
      root!.render(
        <CssSection
          look={plainLook}
          set={vi.fn()}
          advanced
          ev="follow"
          media={[]}
          onUploaded={vi.fn()}
        />,
      ),
    )
    expect(host.querySelector('[role="alert"]')).toBeNull()
  })

  it('strips variation prefixes in CustomCodeSection and disables save on unsafe CSS', async () => {
    const saved = newVariation('Main Look', '{name}')
    saved.custom_enabled = true
    const draft = structuredClone(saved)
    draft.css = 'a{background:u\\72l(https://x)}'

    const rule: AlertRule = {
      id: 'r1',
      name: 'Follows',
      enabled: true,
      kinds: ['follow'],
      platforms: ['twitch'],
      variations: [saved],
      interrupt: false,
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <CustomCodeSection
          rule={rule}
          platform="twitch"
          busy={false}
          onSave={vi.fn()}
          drafts={new Map([['r1:' + saved.id, draft]])}
          onDraft={vi.fn()}
        />,
      ),
    )

    expect(host.textContent).toContain(
      "Preview paused: url() can only use data:image/… pictures; files from the internet aren't allowed.",
    )
    expect(host.textContent).not.toContain("variation 'Main Look'")
    expect(host.textContent).not.toContain("Variation 'Main Look'")
    const saveBtn = [...host.querySelectorAll('button')].find((b) =>
      b.textContent?.includes('Save custom code'),
    )
    expect(saveBtn?.disabled).toBe(true)
  })

  it('hides CssSection when custom code is on in the draft and restores it with its text when turned off', async () => {
    const saved = newVariation('Main Look', '{name}')
    saved.custom_enabled = false
    saved.css = '.custom-card { color: red; }'

    const look = baseLook({ css: '.fa-title { color: gold; }' })
    const rule: AlertRule = {
      id: 'r1',
      name: 'Follows',
      enabled: true,
      kinds: ['follow'],
      platforms: ['twitch'],
      variations: [saved],
      interrupt: false,
    }

    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    const drafts = new Map<string, ReturnType<typeof newVariation>>()

    const renderSection = async () => {
      await act(async () =>
        root!.render(
          <CustomCodeSection
            rule={rule}
            platform="twitch"
            busy={false}
            onSave={vi.fn()}
            drafts={drafts}
            onDraft={(k, d) => {
              if (d) drafts.set(k, d)
              else drafts.delete(k)
            }}
            designCss={
              <CssSection
                look={look}
                set={vi.fn()}
                advanced
                ev="follow"
                media={[]}
                onUploaded={vi.fn()}
              />
            }
          />,
        ),
      )
    }

    await renderSection()
    // Custom code is off: design CssSection shows with its text, and only the switch of custom code shows.
    expect(host.querySelectorAll('textarea')).toHaveLength(1)
    expect(host.querySelector('textarea')?.value).toBe('.fa-title { color: gold; }')
    expect(host.querySelector('[role="switch"]')?.getAttribute('aria-checked')).toBe('false')

    // Turn the switch on in the unsaved draft.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[role="switch"]')?.click()
    })
    await renderSection()
    // Now CssSection is hidden; only Custom HTML and Custom CSS (custom code) show.
    const areasOn = [...host.querySelectorAll('textarea')]
    expect(areasOn).toHaveLength(2)
    expect(areasOn[0]?.value).toContain('custom-card')
    expect(areasOn[1]?.value).toBe('.custom-card { color: red; }')
    expect(look.css).toBe('.fa-title { color: gold; }')

    // Turn the switch back off: CssSection returns with its text intact.
    await act(async () => {
      host.querySelector<HTMLButtonElement>('[role="switch"]')?.click()
    })
    await renderSection()
    expect(host.querySelectorAll('textarea')).toHaveLength(1)
    expect(host.querySelector('textarea')?.value).toBe('.fa-title { color: gold; }')
  })
})
