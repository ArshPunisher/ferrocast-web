import { describe, expect, it } from 'vitest'
import { KIND_GROUPS, friendlyKind, kindMatches, pickKind } from './common'
import {
  freeChannel,
  looksLikeCaptureCard,
  reusedNote,
  soundIsEverywhereByDefault,
  usedChannels,
} from './add-source'
import type { EngineAudio } from '@ferrocast/api'

const entries = KIND_GROUPS.flatMap((g) => g.entries)

describe('Video device in Add a source', () => {
  it('is one entry for cameras and capture cards, named exactly Video device', () => {
    const labels = entries.map((e) => e.label)
    expect(labels.filter((l) => l === 'Video device')).toHaveLength(1)
    expect(labels).not.toContain('Camera')
    expect(labels).not.toContain('Capture card')
  })

  it('is found by camera, webcam, capture, capture card and Elgato', () => {
    const e = entries.find((x) => x.label === 'Video device')!
    for (const word of ['camera', 'webcam', 'capture', 'capture card', 'Elgato', 'video dev']) {
      expect(kindMatches(e, word), word).toBe(true)
    }
    expect(kindMatches(e, 'microphone')).toBe(false)
  })

  it('still opens a source saved as a camera or as a capture card, under any engine kind', () => {
    for (const kind of [
      'macos-avcapture',
      'macos-avcapture-fast',
      'av_capture_input_v2',
      'dshow_input',
      'v4l2_input',
    ]) {
      expect(friendlyKind(kind), kind).toBe('Video device')
    }
    const e = entries.find((x) => x.label === 'Video device')!
    // Whichever of those kinds the engine has is the one the dialog adds.
    expect(
      pickKind(e, { inputs: [{ id: 'dshow_input', name: 'Video Capture Device' }] } as never),
    ).toBe('dshow_input')
    expect(
      pickKind(e, { inputs: [{ id: 'macos-avcapture-fast', name: 'Capture' }] } as never),
    ).toBe('macos-avcapture-fast')
  })

  it('brings its sound along by default for a capture card, not for a webcam', () => {
    expect(looksLikeCaptureCard('Cam Link 4K')).toBe(true)
    expect(looksLikeCaptureCard('Elgato HD60 X')).toBe(true)
    expect(looksLikeCaptureCard('USB3 Video')).toBe(true)
    expect(looksLikeCaptureCard('FaceTime HD Camera')).toBe(false)
    // Elgato's webcam and microphone are not capture cards.
    expect(looksLikeCaptureCard('Elgato Facecam')).toBe(false)
    expect(looksLikeCaptureCard('Elgato Facecam MK.2')).toBe(false)
    expect(looksLikeCaptureCard('Elgato Wave:3')).toBe(false)
    expect(looksLikeCaptureCard('Elgato Game Capture HD60 X')).toBe(true)
    expect(looksLikeCaptureCard(null)).toBe(false)
  })
})

describe('a second source on a device already open', () => {
  it('says calmly that it shares the same picture, not that something went wrong', () => {
    const note = reusedNote('USB Camera')
    expect(note).toContain('shares the same picture')
    expect(note).not.toMatch(/error|couldn|failed|sorry/i)
  })
})

describe('Where a new sound plays', () => {
  it('starts in the scene it was added in on the wide picture too, never in every scene', () => {
    for (const key of ['mic', 'desktop', 'app']) {
      expect(soundIsEverywhereByDefault(key, 'main'), key).toBe(false)
    }
  })

  it('starts in the vertical scene alone on the vertical picture, never in every scene', () => {
    for (const key of ['mic', 'desktop', 'app']) {
      expect(soundIsEverywhereByDefault(key, 'vertical'), key).toBe(false)
    }
  })
})

describe('The global spot a new Everywhere sound takes', () => {
  const row = (name: string, channel: number | null): EngineAudio => ({
    name,
    kind: 'coreaudio_input_capture',
    channel,
    volume_db: 0,
    muted: false,
    monitor: 'off',
  })

  it('counts the spots of both pictures, so a wide-only mic is never replaced from the vertical one', async () => {
    // Mic 3 plays on the wide picture only: the vertical list does not have it.
    const lists = {
      main: [row('Desktop Audio', 1), row('Wide mic', 3)],
      vertical: [row('Desktop Audio', 1)],
    }
    const api = {
      audio: async (_scene: string, canvas?: 'main' | 'vertical') =>
        canvas === 'vertical' ? lists.vertical : lists.main,
    }
    const used = await usedChannels(api, 'Main', 'Tall')
    expect([...used].sort()).toEqual([1, 3])
    // On the vertical picture the next mic goes on 4, not on the wide mic's 3.
    expect(freeChannel(true, used)).toBe(4)
    expect(freeChannel(false, used)).toBe(2)
    // Looking at the vertical list alone would have said 3 was free.
    expect(
      freeChannel(
        true,
        await usedChannels({ audio: async () => lists.vertical }, undefined, 'Tall'),
      ),
    ).toBe(3)
  })

  it('has no spot once all of a kind are used, and no vertical picture is just the wide list', async () => {
    const full = new Set([3, 4, 5, 6])
    expect(freeChannel(true, full)).toBeNull()
    expect(freeChannel(false, full)).toBe(1)
    const only = await usedChannels({ audio: async () => [row('Mic', 3)] }, 'Main', undefined)
    expect([...only]).toEqual([3])
  })
})
