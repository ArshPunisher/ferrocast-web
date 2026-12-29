// @vitest-environment jsdom
// The real player, outside the demo: it opens only once the preview copies are there.
import { act } from 'react'
import { MotionGlobalConfig } from 'motion/react'
import { afterEach, expect, it, vi } from 'vitest'
import { button, click, mountDemo, waitFor, type Mounted } from '../../../lib/test-harness'
import { Reels } from '../../../screens/Reels'
import type { ReelPlayerProps } from '../player'
import { forgetPlace } from './review'

const seen: ReelPlayerProps[] = []
vi.mock('../player', async () => ({
  ...(await vi.importActual<object>('../player/clock')),
  ReelPlayer: (props: ReelPlayerProps) => {
    seen.push(props)
    return <div data-real-player="" />
  },
}))

let m: Mounted | null = null
afterEach(async () => {
  await m?.unmount()
  m = null
  document.body.innerHTML = ''
})

it('gives the player the reel, its copy and a clock, after making the preview copies', async () => {
  MotionGlobalConfig.skipAnimations = true
  forgetPlace()
  m = await mountDemo(<Reels />, { clipStepMs: 60 }, (_, e) => void (e.reels.proxyMissing = true))
  await waitFor(() => !!button(document.body, 'Find moments'))
  await click(button(document.body, 'Find moments'))
  await waitFor(() => document.body.textContent!.includes('Getting the preview ready'))
  expect(document.querySelector('[data-real-player]')).toBeNull()
  await waitFor(() => !!document.querySelector('[data-real-player]'), 'the player', 8000)
  const props = seen.at(-1)!
  const id = document.querySelector('[data-current]')!.getAttribute('data-current')
  expect(props.reelId).toBe(id)
  expect(props.doc.main.length).toBeGreaterThan(0)
  expect(props.className).toBe('rv-player')
  await act(async () => props.clock.play())
  expect(document.querySelector('[aria-label="Pause"]')).not.toBeNull()
})
