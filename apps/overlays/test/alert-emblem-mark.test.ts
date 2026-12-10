// An alert with no picture of its own shows Ferrocast's own mark (the F with its shard), not a
// generic tile with an event icon (a hand with coins for a tip, a heart for a follow...).

import { afterEach, describe, expect, it } from 'vitest'
import {
  baseLook,
  newAlertDesign,
  previewAlert,
  type EventKey,
  type RenderedAlert,
} from '@ferrocast/api'
import { EVENT_ICON_PATHS } from '@ferrocast/ui/event-icons'
import { buildDesignAlert } from '../src/design/alert'

afterEach(() => document.body.replaceChildren())

function built(kind: EventKey, media?: ReturnType<typeof baseLook>['media']) {
  const look = baseLook()
  if (media) look.media = media
  const d = newAlertDesign('Mine', look)
  const a = previewAlert(d, kind, { id: 'e1' }) as RenderedAlert
  const alert = buildDesignAlert(a, { lowMotion: true, mediaUrl: (id) => `/media/${id}` })
  document.body.appendChild(alert.host)
  return alert.host.shadowRoot!
}

describe('the picture slot of an alert without a picture', () => {
  it('draws the Ferrocast mark, not the event icon', () => {
    for (const kind of ['tip', 'follow', 'sub', 'raid', 'bits'] as const) {
      const root = built(kind)
      const box = root.querySelector('.fa-media .fa-emblem')!
      expect(box, kind).not.toBeNull()
      // The F and its two shard pieces.
      expect(box.querySelectorAll('svg.fa-emblem-mark path').length, kind).toBe(3)
      const drawn = [...box.querySelectorAll('path')].map((p) => p.getAttribute('d'))
      for (const icon of EVENT_ICON_PATHS[kind] ?? [])
        expect(drawn, `${kind} must not draw its event icon`).not.toContain(icon)
    }
  })

  it('is still named for screen readers as nothing: it is decoration', () => {
    const svg = built('tip').querySelector('.fa-emblem svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
  })

  it('is what shows when a picture the streamer chose fails to load', () => {
    const root = built('tip', { kind: 'image', ref: 'pic1' })
    const media = root.querySelector('.fa-media')!
    media.querySelector('img')!.dispatchEvent(new Event('error'))
    expect(media.querySelector('img')).toBeNull()
    expect(media.querySelectorAll('.fa-emblem svg.fa-emblem-mark').length).toBe(1)
  })
})
