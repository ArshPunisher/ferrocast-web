import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import type { EngineItem } from '@ferrocast/api'
import { GuestLists, bentoCandidateIds } from './guests'
import { KIND_GROUPS } from './common'

const noop = () => undefined
const view = (p: Partial<Parameters<typeof GuestLists>[0]>) =>
  renderToStaticMarkup(
    <GuestLists
      invites={[]}
      guests={[]}
      busy={null}
      onCopy={noop}
      onMake={noop}
      onRemove={noop}
      onHangUp={noop}
      {...p}
    />,
  )

describe('guests', () => {
  it('are a kind to add, beside the camera', () => {
    const capture = KIND_GROUPS.find((g) => g.label === 'Capture')
    expect(capture?.entries.find((e) => e.key === 'guest')?.guest).toBe(true)
  })

  it('start with a way to make the first link', () => {
    const html = view({})
    expect(html).toContain('No links yet.')
    expect(html).toContain('New guest link')
    expect(html).toContain('Nobody yet.')
  })

  it('list each link to copy or remove, and each guest to hang up on', () => {
    const html = view({
      invites: [
        {
          id: 'abc',
          label: 'Co-host Sam',
          url: 'https://x/app/guest.html#tok',
          created_ms: 1,
          expires_ms: 2,
        },
      ],
      guests: [
        { name: 'Asha', source: 'Guest: Asha', connected: true, video: true, audio: true },
        { name: 'Ravi', source: 'Guest: Ravi', connected: false, video: false, audio: false },
      ],
    })
    expect(html).toContain('Co-host Sam')
    expect(html).toContain('https://x/app/guest.html#tok')
    // A phone scans the link instead of having it sent.
    expect(html).toContain('aria-label="Show QR code"')
    expect(html).toContain('aria-label="Copy link"')
    expect(html).toContain('aria-label="Remove link"')
    expect(html).toContain('Asha')
    expect(html).toContain('Connected')
    expect(html).toContain('Connecting')
    expect(html.match(/Hang up/g)?.length).toBe(2)
  })

  it('shows Backstage/On air badges and Arrange bento grid button when 2+ cameras or guests exist', () => {
    const items: EngineItem[] = [
      {
        id: 1,
        name: 'Cam A',
        kind: 'av_capture_input_v2',
        visible: true,
        locked: false,
        audio: false,
        group: false,
        blend: 'normal',
        scale_filter: 'off',
        frame: [1920, 0, 0, 1080, 0, 0],
        children: [],
      },
      {
        id: 2,
        name: 'Guest: Asha',
        kind: 'browser_source',
        visible: false,
        locked: false,
        audio: true,
        group: false,
        blend: 'normal',
        scale_filter: 'off',
        frame: [1280, 0, 0, 720, 0, 0],
        children: [],
      },
    ]
    expect(bentoCandidateIds(items, ['Guest: Asha'])).toEqual([1, 2])
    const html = view({
      guests: [{ name: 'Asha', source: 'Guest: Asha', connected: true, video: true, audio: true }],
      items,
      onToggleVisible: noop,
      onArrangeBento: noop,
    })
    expect(html).toContain('Backstage')
    expect(html).toContain('Show on air')
    expect(html).toContain('Arrange bento grid')
  })
})
