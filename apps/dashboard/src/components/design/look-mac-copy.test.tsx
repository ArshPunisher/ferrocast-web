import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { baseLook, type AlertLook, type Media } from '@ferrocast/api'
import { LookSection } from './inspector'
import { useLive } from '../../lib/store'

let root: Root | null = null
let host: HTMLDivElement

beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  host = document.body.appendChild(document.createElement('div'))
  useLive.setState({ conn: { client: { upload: vi.fn() } } as never })
})
afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

const video = (id: string, name: string): Media =>
  ({ id, name, kind: 'video', size: 1000, mime: 'video/mp4' }) as unknown as Media

const render = async (look: AlertLook, set = vi.fn()) => {
  root = createRoot(host)
  await act(async () =>
    root!.render(
      <LookSection
        look={look}
        set={set}
        advanced
        ev="follow"
        media={[video('webm1', 'alert.webm'), video('mp41', 'alert-mac.mp4')]}
        onUploaded={vi.fn()}
      />,
    ),
  )
  return set
}

describe('an alert video can have a Mac copy', () => {
  it('shows the Mac copy picker for a video, not for a picture or the event art', async () => {
    await render({ ...baseLook(), media: { kind: 'video', ref: 'webm1' } })
    expect(host.textContent).toContain('Mac copy')
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
    host = document.body.appendChild(document.createElement('div'))
    await render({ ...baseLook(), media: { kind: 'image', ref: 'webm1' } })
    expect(host.textContent).not.toContain('Mac copy')
  })

  it('shows the chosen copy', async () => {
    await render({ ...baseLook(), media: { kind: 'video', ref: 'webm1', alt_ref: 'mp41' } })
    expect(host.textContent).toContain('alert-mac.mp4')
  })
})
