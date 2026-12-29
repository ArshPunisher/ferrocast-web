import { describe, expect, it } from 'vitest'
import { parseLiveFrame, producerCueText, proPanelState, remoteAllowed, type ProView } from '../src'

const seat = { link: null, person: null, private: { scenes: [], sounds: [] } }
const frame = (type: string, data: unknown) => parseLiveFrame(JSON.stringify({ v: 1, type, data }))

describe('producer seat', () => {
  it('reads its live messages and drops broken ones', () => {
    expect(frame('producer_seat', seat)).toMatchObject({ data: seat })
    expect(frame('producer_cue', { cue: 'mic', at: 1 })).toMatchObject({ data: { cue: 'mic' } })
    expect(frame('producer_seat', { ...seat, private: null })).toBeNull()
    expect(frame('producer_seat', { ...seat, person: {} })).toBeNull()
    expect(frame('producer_seat', { ...seat, link: { expires_at: 1 } })).toBeNull()
    expect(frame('producer_cue', { at: 1 })).toBeNull()
    expect(frame('producer_cue', { cue: 'mic' })).toBeNull()
    expect(frame('producer_seat', { ...seat, person: { name: 'Pat' } })).toBeNull()
    expect(frame('producer_seat', { ...seat, link: { url: '/join' } })).toBeNull()
    expect(frame('producer_seat', { ...seat, private: { scenes: [1], sounds: [] } })).toBeNull()
  })

  it('knows its cues and nothing else', () => {
    expect(producerCueText('mic')).toBe('Check your mic')
    expect(producerCueText('toString')).toBeNull()
  })

  it('stays hidden when the Pro answer has no feature list', () => {
    expect(proPanelState({ active: true } as ProView, 'producer_seat')).toBe('hidden')
  })

  it('is nobody’s phone’s to give or use', () => {
    for (const role of ['owner', 'mod'] as const)
      for (const [m, p] of [
        ['GET', '/producer/seat'],
        ['POST', '/producer/seat'],
        ['PUT', '/producer/private'],
        ['GET', '/producer/show'],
      ] as const)
        expect(remoteAllowed(role, m, p), `${role} ${m} ${p}`).toBe(false)
  })
})
