// The owner does not want a made-up second line on alerts (6 Dec, item 31): a sample tip has no
// message of its own, so a test alert and every gallery thumbnail show only the title. A real
// tip's message is the tipper's own words and still shows.

import { describe, expect, it } from 'vitest'
import { BUILTINS } from '../../designs/src'
import { previewAlert } from '../src/design'
import { anySample } from '../src/samples'
import type { FerroEvent } from '../src/types'

describe('sample alerts', () => {
  it('a sample tip carries no message', () => {
    const e = anySample('tip') as FerroEvent
    expect(e.kind.type).toBe('tip')
    if (e.kind.type === 'tip') expect(e.kind.message).toBeNull()
  })

  it('no built-in alert shows a made-up second line for a sample tip', () => {
    const lines: string[] = []
    for (const d of BUILTINS) {
      if (d.kind !== 'alert') continue
      const a = previewAlert(d, 'tip')
      if (a?.body) lines.push(`${d.id}: ${a.body}`)
    }
    expect(lines).toEqual([])
  })
})
