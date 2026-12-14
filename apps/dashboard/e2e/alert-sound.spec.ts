// Item 39 (6 Dec): the owner picked Cascade in the editor and heard nothing in the Mac app.
// A sound must never start on an audio context that is not running (WebKit makes one that is
// created outside a click "suspended"), and the first click anywhere must wake the contexts.
import { expect, test } from '@playwright/test'
import { open } from './helpers'

type Probe = { starts: string[]; ctxs: AudioContext[] }

test('a picked sound starts on a running audio context', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __probe: Probe }
    w.__probe = { starts: [], ctxs: [] }
    const AC =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    class Spy extends AC {
      constructor(...a: ConstructorParameters<typeof AC>) {
        super(...a)
        w.__probe.ctxs.push(this)
      }
    }
    ;(window as unknown as { AudioContext: unknown }).AudioContext = Spy
    ;(window as unknown as { webkitAudioContext: unknown }).webkitAudioContext = Spy
    const start = AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start = function (...a) {
      const secs = this.buffer ? this.buffer.duration.toFixed(2) : 'none'
      w.__probe.starts.push(`${secs}:${(this.context as AudioContext).state}`)
      return start.apply(this, a as never)
    }
  })
  await open(page, 'alerts/follow')
  await page.getByRole('tab', { name: 'Sound' }).click()
  // Any click wakes the page's audio contexts.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const p = (window as unknown as { __probe: Probe }).__probe
        return p.ctxs.length > 0 && p.ctxs.every((c) => c.state === 'running')
      }),
    )
    .toBe(true)
  await page.getByTestId('sound-trigger').click()
  await page
    .getByTestId('sound-picker')
    .getByRole('option', { name: /Cascade/ })
    .click()
  // Cascade is about 1.8 s long (1.81 s decoded on a Mac, 1.85 s by WebKit on Linux, where the
  // decoder keeps a little more padding): it started, and every start so far was on a running context.
  await expect
    .poll(() =>
      page.evaluate(() =>
        (window as unknown as { __probe: Probe }).__probe.starts.some((s) => {
          const [secs, state] = s.split(':')
          return Number(secs) >= 1.7 && Number(secs) <= 1.95 && state === 'running'
        }),
      ),
    )
    .toBe(true)
  const starts = await page.evaluate(() => (window as unknown as { __probe: Probe }).__probe.starts)
  expect(starts.filter((s) => !s.endsWith(':running'))).toEqual([])
})
