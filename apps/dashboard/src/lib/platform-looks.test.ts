import { describe, expect, it } from 'vitest'
import {
  baseLook,
  looksFor,
  newAlertDesign,
  type AlertDesign,
  type DesignVariation,
} from '@ferrocast/api'
import { mergePlatformLooks, platformLookCount } from './platform-looks'
import { MAX_VARIATIONS } from '@ferrocast/api'

const vari = (id: string, platform?: 'twitch' | 'kick'): DesignVariation => ({
  id,
  name: id,
  condition: platform ? null : null,
  priority: 0,
  look: baseLook(),
})

function withPlatformLooks(): AlertDesign {
  const d = newAlertDesign('Mine') as AlertDesign
  d.content.events.follow = { variations: [vari('follow-0')] }
  d.content.platform_events = {
    twitch: { follow: { variations: [vari('t-follow-a'), vari('t-follow-b')] } },
    kick: { sub: { variations: [vari('k-sub')] } },
  }
  return d
}

describe('looks the older Alerts editor saved per platform', () => {
  it('counts them', () => {
    expect(platformLookCount(withPlatformLooks())).toBe(3)
    expect(platformLookCount(newAlertDesign('Plain') as AlertDesign)).toBe(0)
  })

  it('merges them into the event list as looks limited to that platform, and drops the old map', () => {
    const { design, merged } = mergePlatformLooks(withPlatformLooks())
    expect(merged).toBe(3)
    expect(design.content.platform_events).toBeUndefined()
    const follow = looksFor(design, 'follow')
    expect(follow.map((v) => v.id)).toEqual(['follow-0', 't-follow-a-twitch', 't-follow-b-twitch'])
    // Each is for its platform and beats the looks for every platform, as the old map did.
    expect(follow[1]!.condition).toEqual({ type: 'platform_is', platform: 'twitch' })
    expect(follow[1]!.priority).toBeGreaterThan(follow[0]!.priority)
    // An event with no look of its own keeps its plainer look beside the platform one.
    const sub = looksFor(design, 'sub')
    expect(sub.some((v) => v.condition === null)).toBe(true)
    expect(sub.find((v) => v.id === 'k-sub-kick')!.condition).toEqual({
      type: 'platform_is',
      platform: 'kick',
    })
  })

  it('the tip page’s looks replace the tip event’s own (it is the only source)', () => {
    const d = newAlertDesign('Mine') as AlertDesign
    d.content.events.tip = { variations: [vari('tip-0')] }
    d.content.platform_events = { tips: { tip: { variations: [vari('tp-0')] } } }
    const { design } = mergePlatformLooks(d)
    expect(looksFor(design, 'tip').map((v) => v.id)).toEqual(['tp-0-tips'])
  })

  it('leaves a design with no such looks as it is', () => {
    const d = newAlertDesign('Plain') as AlertDesign
    expect(mergePlatformLooks(d)).toEqual({ design: d, merged: 0 })
  })

  // Review #4: the saved design must stay valid (1 to 10 looks per event, ids up to 64 characters).
  it('keeps every id within 64 characters, and unique', () => {
    const long = 'a'.repeat(62)
    const d = newAlertDesign('Mine') as AlertDesign
    d.content.events.follow = { variations: [vari('follow-0')] }
    d.content.platform_events = {
      twitch: { follow: { variations: [vari(long), vari(long + 'b')] } },
    }
    const { design } = mergePlatformLooks(d)
    const ids = looksFor(design, 'follow').map((v) => v.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) {
      expect(id.length).toBeLessThanOrEqual(64)
      expect(id).toMatch(/^[A-Za-z0-9._-]+$/)
    }
  })

  it('leaves an event whose looks would not all fit in the 10-look limit where it is', () => {
    const d = newAlertDesign('Mine') as AlertDesign
    d.content.events.follow = {
      variations: Array.from({ length: 8 }, (_, i) => vari(`f${i}`)),
    }
    d.content.platform_events = {
      twitch: { follow: { variations: [vari('t0'), vari('t1'), vari('t2')] } },
      kick: { sub: { variations: [vari('k0')] } },
    }
    const { design, merged } = mergePlatformLooks(d)
    // The follow looks do not fit (8 + 3): they stay for the older list; the sub look moves.
    expect(merged).toBe(1)
    expect(looksFor(design, 'follow')).toHaveLength(8)
    expect(platformLookCount(design)).toBe(3)
    expect(design.content.platform_events?.twitch?.follow?.variations).toHaveLength(3)
    expect(design.content.platform_events?.kick).toBeUndefined()
    for (const k of ['follow', 'sub'] as const)
      expect(looksFor(design, k).length).toBeLessThanOrEqual(MAX_VARIATIONS)
  })

  it('an empty tip page does not erase the tip event’s own looks', () => {
    const d = newAlertDesign('Mine') as AlertDesign
    d.content.events.tip = { variations: [vari('tip-0')] }
    d.content.platform_events = {
      tips: { tip: { variations: [] } },
      kick: { sub: { variations: [vari('k0')] } },
    }
    const { design } = mergePlatformLooks(d)
    expect(looksFor(design, 'tip').map((v) => v.id)).toEqual(['tip-0'])
  })
})
