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
})
