import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { MAX_REEL, type ReelDoc, type Track } from '@ferrocast/api'
import { describe, expect, it } from 'vitest'
import {
  MAX_MARKERS,
  MAX_SOURCE_MS,
  MAX_TRACKS,
  validateMediaRef,
  validatePlace,
  validateReelDoc,
  validateTextStyle,
} from './validate'

const fixturePath = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/full.json',
)
const tracksFixturePath = resolve(
  __dirname,
  '../../../../../../../ferrocast/docs/plan/reels-fixtures/tracks.json',
)

function loadFixture(): ReelDoc {
  return JSON.parse(readFileSync(fixturePath, 'utf8')) as ReelDoc
}

function loadTracksFixture(): ReelDoc {
  return JSON.parse(readFileSync(tracksFixturePath, 'utf8')) as ReelDoc
}

describe.skipIf(!existsSync(fixturePath))('validateReelDoc against shared fixture', () => {
  it('accepts the shared full.json fixture', () => {
    const doc = loadFixture()
    expect(validateReelDoc(doc)).toBeNull()
  })

  it('rejects bad media and font refs with doc.rs messages', () => {
    const badRefs = [
      { kind: 'clip', ref: '../a.mp4' },
      { kind: 'clip', ref: '/etc/passwd' },
      { kind: 'import', ref: 'a/b.png' },
      { kind: 'import', ref: 'C:evil.png' },
      { kind: 'pack', ref: 'essentials/../../x' },
      { kind: 'pack', ref: 'essentials' },
      { kind: 'pack', ref: 'essentials/a\\b' },
      { kind: 'import', ref: '' },
    ] as const
    for (const ref of badRefs) {
      expect(validateMediaRef(ref)).toBe("A file in this reel has a name that can't be used.")
    }
    expect(validateMediaRef({ kind: 'pack', ref: 'essentials/fonts/Anton.ttf' })).toBeNull()
    expect(validateMediaRef({ kind: 'pack', ref: `${'a'.repeat(190)}/b.png` })).toBeNull()
    expect(validateMediaRef({ kind: 'import', ref: 'a'.repeat(201) })).toBe(
      'File name: at most 200 characters.',
    )
    expect(validateMediaRef({ kind: 'import', ref: 'bad\u0007name.png' })).toBe(
      "File name: it has a character that can't be shown.",
    )
  })

  it('matches all doc.rs limits and exact messages', () => {
    // Version
    {
      const d = loadFixture()
      ;(d as { v: number }).v = 2
      expect(validateReelDoc(d)).toBe(
        'This reel was made by a newer Ferrocast. Update the app to open it.',
      )
    }

    // Title & hashtags
    {
      const d = loadFixture()
      d.title = 'x'.repeat(101)
      expect(validateReelDoc(d)).toBe('Title: at most 100 characters.')
    }
    {
      const d = loadFixture()
      d.title = 'ok\u0000bad'
      expect(validateReelDoc(d)).toBe("Title: it has a character that can't be shown.")
    }
    {
      const d = loadFixture()
      d.hashtags = Array.from({ length: 31 }, (_, i) => `tag${i}`)
      expect(validateReelDoc(d)).toBe('Hashtags: at most 30.')
    }
    {
      const d = loadFixture()
      d.hashtags = ['a'.repeat(61)]
      expect(validateReelDoc(d)).toBe('Hashtag: at most 60 characters.')
    }

    // Canvas & fps
    {
      const d = loadFixture()
      d.canvas.w = 1081
      expect(validateReelDoc(d)).toBe('Canvas: 240 to 1920, even numbers.')
    }
    {
      const d = loadFixture()
      ;(d.canvas as { fps: number }).fps = 24
      expect(validateReelDoc(d)).toBe('Frame rate: 30 or 60.')
    }

    // Transition room (from doc.rs tests)
    {
      const d = loadFixture()
      d.main[1]!.transition = { kind: 'fade', dur: 1900 }
      expect(validateReelDoc(d)).toBe('A transition is longer than the parts allow.')
    }
    {
      const d = loadFixture()
      d.main[0]!.transition = { kind: 'fade', dur: 100 }
      expect(validateReelDoc(d)).toBe("The first part can't have a transition before it.")
    }

    // Speed NaN
    {
      const d = loadFixture()
      d.main[0]!.speed = Number.NaN
      expect(validateReelDoc(d)).toBe('Speed: 0.25 to 4.')
    }

    // Injection in colour hex
    {
      const d = loadFixture()
      d.texts[0]!.style.colour = '#ffa424}{\\p1'
      expect(validateReelDoc(d)).toBe('Text colour: use a colour like #ffa424.')
    }

    // Missing media ref
    {
      const d = loadFixture()
      d.media = {}
      expect(validateReelDoc(d)).toBe('A file this reel uses is missing from its list.')
    }

    // Zoom past part & overlap
    {
      const d = loadFixture()
      d.main[0]!.zooms[0]!.at = 999_999
      expect(validateReelDoc(d)).toBe('A zoom goes past its part.')
    }
    {
      const d = loadFixture()
      d.main[0]!.zooms = [
        { at: 0, dur: 1000, in_dur: 200, out_dur: 200, scale: 1.2, cx: 0.5, cy: 0.5, ease: 'out' },
        {
          at: 900,
          dur: 1000,
          in_dur: 200,
          out_dur: 200,
          scale: 1.2,
          cx: 0.5,
          cy: 0.5,
          ease: 'out',
        },
      ]
      expect(validateReelDoc(d)).toBe('Two zooms overlap.')
    }

    // Missing camera recording
    {
      const d = loadFixture()
      d.main[0]!.cam = null
      expect(validateReelDoc(d)).toBe('This part has no camera recording.')
    }

    // Crop limits
    {
      const d = loadFixture()
      d.main[0]!.layout.panes[0]!.crop.w = 0.01
      expect(validateReelDoc(d)).toBe('Crop: 0.02 to 1.')
    }
    {
      const d = loadFixture()
      d.main[0]!.layout.panes[0]!.crop = { x: 0.6, y: 0, w: 0.5, h: 1 }
      expect(validateReelDoc(d)).toBe('A crop goes past the picture.')
    }

    // Total reel max
    {
      const d = loadFixture()
      d.main[0]!.out = d.main[0]!.in + 185_000
      expect(validateReelDoc(d)).toBe('A reel can be up to 3 minutes long.')
    }

    // Duplicate ids
    {
      const d = loadFixture()
      d.texts[0]!.id = 's1'
      expect(validateReelDoc(d)).toBe('Two items share an id.')
    }

    // Overlays / keys / captions
    {
      const d = loadFixture()
      d.overlays[0]!.keys = [
        { at: 400, ease: 'out', x: 100, y: 100, scale: 1, rotation: 0 },
        { at: 400, ease: 'out', x: 200, y: 200, scale: 1, rotation: 0 },
      ]
      expect(validateReelDoc(d)).toBe('Keyframes are out of order.')
    }
    {
      const d = loadFixture()
      d.captions!.max_words = 9
      expect(validateReelDoc(d)).toBe('Words at a time: 1 to 8.')
    }
    {
      const d = loadFixture()
      d.captions!.words[1]!.at = 100
      expect(validateReelDoc(d)).toBe('Caption words are out of order.')
    }
    {
      const d = loadFixture()
      d.captions!.words[0]!.text = '   '
      expect(validateReelDoc(d)).toBe('A caption word has no text or no time.')
    }
    {
      const d = loadFixture()
      d.audio[0]!.fade_in = 600
      d.audio[0]!.fade_out = 500
      expect(validateReelDoc(d)).toBe('The fades are longer than the sound.')
    }
  })

  it("has the engine's limits for cameras and source times", () => {
    const d = loadFixture()
    const part = d.main[0]!
    part.cam = null
    part.cam_area = null
    part.layout.panes[0]!.from = 'cam'
    expect(validateReelDoc(d)).toBe('This part has no camera recording.')
    // The camera can be an area of the recording itself.
    part.cam_area = { x: 0.7, y: 0.7, w: 0.3, h: 0.3 }
    expect(validateReelDoc(d)).toBeNull()

    d.captions!.words.at(-1)!.end = MAX_SOURCE_MS + 1
    expect(validateReelDoc(d)).toBe('A caption word is outside the reel.')
    const e = loadFixture()
    e.audio[0]!.in = MAX_SOURCE_MS + 1
    expect(validateReelDoc(e)).toBe('A sound starts past the end of its file.')
  })

  it('validates standalone Place and TextStyle helpers', () => {
    expect(validatePlace({ x: 0, y: 0, scale: 1, rotation: 0 })).toBeNull()
    expect(validatePlace({ x: 0, y: 0, scale: 0, rotation: 0 })).toBe('Scale: 0.01 to 20.')
    const doc = loadFixture()
    expect(validateTextStyle(doc.texts[0]!.style)).toBeNull()
    expect(validateTextStyle({ ...doc.texts[0]!.style, size: 4 })).toBe('Text size: 8 to 800.')
  })

  it.skipIf(!existsSync(tracksFixturePath))(
    'accepts tracks.json fixture and enforces D24-D31 track, marker, and voice sound rules',
    () => {
      const tracksDoc = loadTracksFixture()
      expect(validateReelDoc(tracksDoc)).toBeNull()

      // AudioItem speed, loop, voice, and source_end checks
      {
        const d = loadTracksFixture()
        const voice = d.audio.find((a) => a.voice)!
        expect(voice).toBeDefined()
        voice.speed = 0.2
        expect(validateReelDoc(d)).toBe('Speed: 0.25 to 4.')
      }
      {
        const d = loadTracksFixture()
        const bgm = d.audio.find((a) => !a.voice)!
        bgm.loop = true
        bgm.speed = 1.5
        expect(validateReelDoc(d)).toBe('A looping sound plays at its normal speed.')
      }
      {
        const d = loadTracksFixture()
        d.audio.find((a) => a.voice)!.duck = true
        expect(validateReelDoc(d)).toBe("The stream's sound can't loop or go quiet under itself.")
      }
      {
        const d = loadTracksFixture()
        d.audio.find((a) => a.voice)!.loop = true
        expect(validateReelDoc(d)).toBe("The stream's sound can't loop or go quiet under itself.")
      }
      {
        const d = loadTracksFixture()
        const voice = d.audio.find((a) => a.voice)!
        voice.speed = 2
        voice.in = MAX_SOURCE_MS - voice.dur
        expect(validateReelDoc(d)).toBe('A sound starts past the end of its file.')
      }
      {
        const d = loadTracksFixture()
        d.audio.find((a) => a.voice)!.link = 'bad id!'
        expect(validateReelDoc(d)).toBe("An item has an id that can't be used.")
      }

      // Track limits, ids, picture/sound field separation
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'audio:01' as Track['id'] }]
        expect(validateReelDoc(d)).toBe("This reel has a track that can't be used.")
      }
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'audio:21' as Track['id'] }]
        expect(validateReelDoc(d)).toBe("This reel has a track that can't be used.")
      }
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'sound' }, { id: 'sound' }]
        expect(validateReelDoc(d)).toBe('A track is listed twice.')
      }
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'video', mute: true }]
        expect(validateReelDoc(d)).toBe('A picture track has no sound to change.')
      }
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'overlay:0', volume: 80 }]
        expect(validateReelDoc(d)).toBe('A picture track has no sound to change.')
      }
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'sound', hidden: true }]
        expect(validateReelDoc(d)).toBe('A sound track has no picture to hide.')
      }
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'sound', name: 'x'.repeat(41) }]
        expect(validateReelDoc(d)).toBe('Track name: at most 40 characters.')
      }
      {
        const d = loadTracksFixture()
        d.tracks = [{ id: 'sound', volume: 201 }]
        expect(validateReelDoc(d)).toBe('Volume: 0 to 200.')
      }
      {
        const d = loadTracksFixture()
        d.tracks = Array.from({ length: MAX_TRACKS + 1 }, (_, i) => ({
          id: (i === 0 ? 'video' : `audio:${i}`) as 'video',
        }))
        expect(validateReelDoc(d)).toBe('This reel has too many tracks.')
      }

      // Marker limits, uniqueness, time, colour, label
      {
        const d = loadTracksFixture()
        d.markers = [{ id: 's1', at: 500, colour: 'orange', label: 'dup' }]
        expect(validateReelDoc(d)).toBe('Two items share an id.')
      }
      {
        const d = loadTracksFixture()
        d.markers = [{ id: 'm1', at: MAX_REEL + 1, colour: 'orange', label: 'late' }]
        expect(validateReelDoc(d)).toBe('A marker is outside the reel.')
      }
      {
        const d = loadTracksFixture()
        d.markers = [{ id: 'm1', at: 500, colour: 'navy', label: 'y'.repeat(61) }]
        expect(validateReelDoc(d)).toBe('Marker: at most 60 characters.')
      }
      {
        const d = loadTracksFixture()
        d.markers = Array.from({ length: MAX_MARKERS + 1 }, (_, i) => ({
          id: `mk${i}`,
          at: i * 100,
          colour: 'grey' as const,
          label: `M${i}`,
        }))
        expect(validateReelDoc(d)).toBe('Markers: at most 100.')
      }
    },
  )

  it('accepts every D34 transition preset kind and rejects unknown kinds', () => {
    const d = loadFixture()
    expect(d.main.length).toBeGreaterThanOrEqual(2)
    for (const kind of [
      'dissolve',
      'pixelize',
      'radial',
      'circle_crop',
      'rect_crop',
      'smooth_left',
      'smooth_right',
      'smooth_up',
      'smooth_down',
      'vert_open',
      'vert_close',
      'horz_open',
      'horz_close',
      'diag_tl',
      'diag_tr',
      'diag_bl',
      'diag_br',
      'slice_left',
      'slice_right',
      'slice_up',
      'slice_down',
      'fade_grays',
      'wipe_tl',
      'wipe_tr',
      'wipe_bl',
      'wipe_br',
      'squeeze_h',
      'squeeze_v',
      'fade_fast',
      'fade_slow',
    ] as const) {
      d.main[1]!.transition = { kind, dur: 250 }
      expect(validateReelDoc(d), kind).toBeNull()
    }
    ;(d.main[1]!.transition as { kind: string }).kind = 'blur'
    expect(validateReelDoc(d)).toBe('A transition is longer than the parts allow.')
  })

  it('accepts every D35 text animation kind on enter and exit and rejects invalid ones', () => {
    const d = loadFixture()
    expect(d.texts.length).toBeGreaterThanOrEqual(1)
    for (const anim of ['zoom', 'bounce', 'blur', 'typewriter', 'spin', 'flip', 'wipe'] as const) {
      d.texts[0]!.enter = anim
      d.texts[0]!.exit = anim
      expect(validateReelDoc(d), anim).toBeNull()
    }
    ;(d.texts[0]!.enter as string) = 'shake'
    expect(validateReelDoc(d)).not.toBeNull()
  })
})
