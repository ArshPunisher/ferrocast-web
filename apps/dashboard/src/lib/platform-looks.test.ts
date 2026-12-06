import { describe, expect, it } from 'vitest'
import {
  baseLook,
  looksFor,
  newAlertDesign,
  type AlertDesign,
  type DesignVariation,
} from '@ferrocast/api'
import { mergePlatformLooks, platformLookCount } from './platform-looks'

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
})
