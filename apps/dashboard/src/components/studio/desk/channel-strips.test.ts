import { describe, expect, it, vi } from 'vitest'
import type { EngineAudio, EngineFilter } from '@ferrocast/api'
import {
  DUCK_FILTER_NAME,
  applyChannelStrip,
  findPrimaryMic,
  isMicAudio,
  planChannelStrip,
} from './channel-strips'

const audio = (over: Partial<EngineAudio> = {}): EngineAudio => ({
  name: 'Mic',
  kind: 'coreaudio_input_capture',
  channel: null,
  volume_db: 0,
  muted: false,
  monitor: 'off',
  ...over,
})

describe('channel-strips', () => {
  it('prefers explicit mic flag and never returns excluded source', () => {
    const list = [
      audio({ name: 'USB Mic', kind: 'coreaudio_input_capture', mic: false }),
      audio({ name: 'Capture', kind: 'av_capture_input_v2', mic: true }),
      audio({ name: 'Music', kind: 'coreaudio_output_capture' }),
    ]
    expect(isMicAudio(list[1]!)).toBe(true)
    expect(isMicAudio(list[2]!)).toBe(false)
    expect(findPrimaryMic(list, 'Music')).toBe('Capture')
    expect(findPrimaryMic(list, 'Capture')).toBe('USB Mic')
    expect(findPrimaryMic([list[2]!], 'Music')).toBeNull()
  })

  it('plans Clean Voice and Late-Night Mic while skipping existing stages', () => {
    const clean = planChannelStrip('clean_voice', { existingKinds: [], sourceName: 'Mic' })
    expect(clean.ok).toBe(true)
    if (clean.ok) {
      expect(clean.filters.map((f) => f.kind)).toEqual([
        'noise_suppress_filter_v2',
        'noise_gate_filter',
        'compressor_filter',
        'limiter_filter',
      ])
      expect(clean.filters[1]?.settings).toMatchObject({ voice_only: true, open_threshold: -34 })
    }

    const late = planChannelStrip('late_night_mic', {
      existingKinds: ['ferrocast_deepfilter', 'expander_filter'],
      sourceName: 'Mic',
    })
    expect(late.ok).toBe(true)
    if (late.ok) {
      expect(late.filters.map((f) => f.kind)).toEqual(['compressor_filter', 'limiter_filter'])
      expect(late.filters[0]?.settings).toMatchObject({ output_gain: 12 })
      expect(late.filters[1]?.settings).toMatchObject({ threshold: -1.5 })
    }
  })

  it('refuses Duck under voice when no distinct microphone exists', () => {
    const missing = planChannelStrip('duck_under_mic', {
      existingKinds: [],
      primaryMic: null,
      sourceName: 'Music',
    })
    expect(missing.ok).toBe(false)

    const self = planChannelStrip('duck_under_mic', {
      existingKinds: [],
      primaryMic: 'Mic',
      sourceName: 'Mic',
    })
    expect(self.ok).toBe(false)

    const ok = planChannelStrip('duck_under_mic', {
      existingKinds: ['compressor_filter'],
      existingNames: ['Other comp'],
      primaryMic: 'Mic',
      sourceName: 'Music',
    })
    expect(ok).toEqual({
      ok: true,
      filters: [
        {
          kind: 'compressor_filter',
          name: DUCK_FILTER_NAME,
          settings: {
            ratio: 4,
            threshold: -28,
            attack_time: 10,
            release_time: 260,
            output_gain: 0,
            sidechain_source: 'Mic',
            voice_only: true,
          },
        },
      ],
    })
  })

  it('avoids name collisions and skips when Duck under voice already exists', async () => {
    const addFilter = vi.fn(async () => undefined)
    const removeFilter = vi.fn(async () => undefined)
    const existing: EngineFilter[] = [{ kind: 'gain_filter', name: 'Voice gate', enabled: true }]
    const res = await applyChannelStrip(
      { addFilter, removeFilter },
      'Mic',
      'clean_voice',
      existing,
      [audio()],
    )
    expect(res.ok).toBe(true)
    if (res.ok) {
      expect(res.skippedAll).toBe(false)
      expect(res.added).toContain('Voice gate 2')
    }

    const skipRes = await applyChannelStrip(
      { addFilter, removeFilter },
      'Music',
      'duck_under_mic',
      [{ kind: 'compressor_filter', name: DUCK_FILTER_NAME, enabled: true }],
      [audio(), audio({ name: 'Music', kind: 'coreaudio_output_capture' })],
    )
    expect(skipRes).toEqual({ ok: true, added: [], skippedAll: true })

    // An unrelated filter sharing the duck preset name must NOT suppress adding the compressor.
    addFilter.mockClear()
    const collisionRes = await applyChannelStrip(
      { addFilter, removeFilter },
      'Music',
      'duck_under_mic',
      [{ kind: 'gain_filter', name: DUCK_FILTER_NAME, enabled: true }],
      [audio(), audio({ name: 'Music', kind: 'coreaudio_output_capture' })],
    )
    expect(collisionRes).toEqual({ ok: true, added: [`${DUCK_FILTER_NAME} 2`], skippedAll: false })
  })

  it('rolls back added filters in reverse order when addFilter fails', async () => {
    const calls: string[] = []
    const addFilter = vi.fn(async (_src: string, f: { name: string }) => {
      calls.push(`add:${f.name}`)
      if (calls.length === 3) throw new Error('boom')
    })
    const removeFilter = vi.fn(async (_src: string, name: string) => {
      calls.push(`rm:${name}`)
    })
    await expect(
      applyChannelStrip({ addFilter, removeFilter }, 'Mic', 'clean_voice', [], [audio()]),
    ).rejects.toThrow('boom')
    expect(calls).toEqual([
      'add:Remove background noise',
      'add:Voice gate',
      'add:Even out loud moments',
      'rm:Voice gate',
      'rm:Remove background noise',
    ])
  })
})
