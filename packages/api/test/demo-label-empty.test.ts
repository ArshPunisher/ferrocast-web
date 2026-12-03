import { describe, expect, it } from 'vitest'
import type { Overlay } from '../src'
import { DemoEngine } from '../src/demo'

// The real engine (crates/engine/src/labels.rs) gives a label that has no value yet an empty text,
// so the overlay hides it; the demo must do the same or the dashboard shows "Latest: " alone.
describe('the demo engine and a label with no value yet', () => {
  it('is empty (hidden), not just the words of its template', () => {
    const engine = new DemoEngine({ autoplay: false, latencyMs: 0 })
    const inner = engine as unknown as {
      labels: Map<string, string>
      labelsFor: (o: Overlay) => Record<string, string>
    }
    const overlay = {
      widgets: [
        {
          id: 'latest',
          kind: 'label',
          config: { source: 'latest_follower', template: 'Latest: {value}', theme: 'molten' },
        },
        {
          id: 'count',
          kind: 'label',
          config: { source: 'session_follows', template: 'Follows: {value}', theme: 'molten' },
        },
      ],
    } as unknown as Overlay
    expect(inner.labelsFor(overlay).latest).toBe('Latest: LunaLagoon')
    inner.labels.delete('latest_follower')
    const got = inner.labelsFor(overlay)
    expect(got.latest).toBe('')
    expect(got.count).toMatch(/^Follows: \d+$/)
    engine.dispose()
  })
})
