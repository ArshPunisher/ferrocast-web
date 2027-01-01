import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { DECAY, Meter, decayed, meterPct, toDb, toPos } from './mixer'
import { KIND_GROUPS, KindTile, PLAIN_TONE, kindTone, virtualCameraAvailable } from './common'
import { topLayerItem } from './scenes'
import { FILTER_OF, NO_FORM } from './common'
import { cloneChoices } from './add-source'
import { filterItems, projectorItem, type MenuItem } from './menu'
import { scaleFor, shownSize } from './transform'
import { fileName } from './library'
import { MAX_SENT_HOLES, historyMenu, overPreview, tbarEnd } from './preview'
import { balanceLabel } from './advanced-audio'
import { previewName, shortcutGroups } from './settings'
import { kbpsBetween, lastsFor, share, sizeText } from './stats-panel'
import { fileName as baseName, ownerText } from './missing-files'
import { asksFirst, hasStreamInfo, turnOffAsk } from './desk'
import { sourceFor } from './file-drop'
import { levelOf, visibleLines } from './log-viewer'
import { recommend } from './auto-config'
import { shortcut } from '../../../lib/os'

type Entry = Exclude<MenuItem, { sep: true } | { heading: string }>

describe('the mixer', () => {
  it('fader positions and dB go both ways like OBS (cubic)', () => {
    expect(toDb(1)).toBe(0)
    expect(toDb(0)).toBe(-100)
    expect(toPos(-100)).toBe(0)
    expect(toPos(0)).toBe(1)
    for (const db of [-60, -30, -18, -6, -0.5]) expect(toDb(toPos(db))).toBeCloseTo(db, 6)
    // Halfway is about -18 dB.
    expect(toDb(0.5)).toBeCloseTo(-18.06, 1)
    // Above 0 dB stays at the top.
    expect(toPos(6)).toBe(1)
  })

  it('meters run from -60 dB to 0 with OBS’s zone edges', () => {
    expect(meterPct(-60)).toBe(0)
    expect(meterPct(-100)).toBe(0)
    expect(meterPct(0)).toBe(100)
    expect(meterPct(12)).toBe(100)
    expect(meterPct(-20)).toBeCloseTo(66.67, 1)
    expect(meterPct(-9)).toBeCloseTo(85, 5)
  })

  it('draws two meters, a peak line and a dB scale, and a slider that says its value', () => {
    const html = renderToStaticMarkup(
      <Meter
        level={{ peak: [-6, -12], magnitude: [-9, -15] }}
        muted={false}
        volumeDb={-6}
        label="Mic volume"
        onVolume={() => undefined}
        scale
      />,
    )
    expect(html).toContain('role="slider"')
    expect(html).toContain('aria-label="Mic volume"')
    expect(html).toContain('aria-valuetext="-6.0 dB"')
    // The six dB marks (0 to 60).
    for (const d of ['60', '30', '0']) expect(html).toContain(`>${d}<`)
    // A locked fader can't be moved or reached by Tab.
    const locked = renderToStaticMarkup(
      <Meter
        level={undefined}
        muted
        volumeDb={-100}
        label="Mic volume"
        onVolume={() => undefined}
        locked
        vertical
      />,
    )
    expect(locked).toContain('aria-disabled="true"')
    expect(locked).toContain('tabindex="-1"')
    expect(locked).toContain('aria-valuetext="Silent"')
    expect(locked).toContain('aria-orientation="vertical"')
  })
})

describe('kind colours', () => {
  it('every kind in Add a source has its group’s colour; others are plain', () => {
    for (const g of KIND_GROUPS)
      for (const e of g.entries)
        for (const k of e.kinds) if (k !== 'scene') expect(kindTone(k)).toBeTruthy()
    expect(kindTone('macos-avcapture')).toBe('var(--fc-twitch)')
    expect(kindTone('screen_capture')).toBe('var(--fc-accent-text)')
    expect(kindTone('image_source')).toBe('var(--fc-pink)')
    expect(kindTone('coreaudio_input_capture')).toBe('var(--fc-ok)')
    expect(kindTone('some_plugin_audio_thing')).toBe('var(--fc-ok)')
    expect(kindTone('some_plugin_thing')).toBe(PLAIN_TONE)
    expect(PLAIN_TONE).toBe('var(--fc-icon)')
    expect(kindTone('scene')).toBe('var(--fc-warn)')
  })

  it('a tile greys out when dimmed', () => {
    expect(renderToStaticMarkup(<KindTile kind="macos-avcapture" />)).toContain(
      'color:var(--fc-twitch)',
    )
    expect(renderToStaticMarkup(<KindTile kind="macos-avcapture" dim />)).toContain(
      'color:var(--fc-text-3)',
    )
  })
})

describe('copy and paste filters', () => {
  it('pastes only what was copied from another source', () => {
    const setFilterClip = vi.fn()
    const paste = vi.fn()
    const none = filterItems('Mic', { filterClip: null, setFilterClip, paste }) as Entry[]
    expect(none.map((m) => m.label)).toEqual(['Copy filters', 'Paste filters'])
    expect(none[1]?.disabled).toBe(true)
    none[0]?.onSelect?.()
    expect(setFilterClip).toHaveBeenCalledWith('Mic')

    const self = filterItems('Mic', { filterClip: 'Mic', setFilterClip, paste }) as Entry[]
    expect(self[1]?.disabled).toBe(true)

    const other = filterItems('Mic', { filterClip: 'Cam', setFilterClip, paste }) as Entry[]
    expect(other[1]?.label).toBe('Paste filters from Cam')
    expect(other[1]?.disabled).toBe(false)
    other[1]?.onSelect?.()
    expect(paste).toHaveBeenCalledWith('Cam')
  })
})

describe('projectors', () => {
  it('offers a window, then full screen on each display', () => {
    const show = vi.fn()
    const screens = [
      { index: 0, name: 'Studio Display', width: 2560, height: 1440, main: true },
      { index: 1, name: 'BenQ', width: 1920, height: 1080, main: false },
    ]
    const item = projectorItem('Projector', screens, show) as Entry
    const sub = (item.items ?? []).filter((m): m is Entry => !('sep' in m))
    expect(sub.map((m) => m.label)).toEqual([
      'In a window',
      'In a window, always on top',
      'Full screen on Studio Display (main)',
      'Full screen on BenQ',
    ])
    sub[0]?.onSelect?.()
    sub[1]?.onSelect?.()
    sub[3]?.onSelect?.()
    expect(show.mock.calls).toEqual([[undefined], [undefined, true], [1]])
    // No displays known yet: just the window.
    const none = projectorItem('Projector', null, show) as Entry
    expect(none.items).toHaveLength(2)
  })
})

describe('edit transform', () => {
  const base = {
    x: 0,
    y: 0,
    rotation: 0,
    scale_x: 0.5,
    scale_y: 0.5,
    alignment: 5,
    bounds: 'none' as const,
    bounds_alignment: 0,
    bounds_width: 0,
    bounds_height: 0,
    crop_left: 100,
    crop_top: 0,
    crop_right: 100,
    crop_bottom: 80,
    width: 1920,
    height: 1080,
  }

  it('shows the size after crop and scale, and finds the scale for a size', () => {
    expect(shownSize(base)).toEqual({ w: 860, h: 500 })
    expect(scaleFor(base, 1720, 1000)).toEqual({ x: 1, y: 1 })
    // A flip stays a flip.
    expect(scaleFor({ ...base, scale_x: -0.5 }, 860, 500)).toEqual({ x: -0.5, y: 0.5 })
    // A source with no size yet can't be sized.
    expect(scaleFor({ ...base, width: 0 }, 100, 100)).toBeNull()
    expect(scaleFor(base, 0, 100)).toBeNull()
  })
})

describe('scene collections and profiles', () => {
  it('exports to a file name any system accepts', () => {
    expect(fileName('Gaming')).toBe('Gaming.json')
    expect(fileName('Show: Live/Late?')).toBe('Show- Live-Late-.json')
    expect(fileName('   ')).toBe('Studio.json')
  })
})

describe('studio mode', () => {
  it('the T-bar finishes near the end, goes back near the start, else holds', () => {
    expect(tbarEnd(0.95)).toBe('finish')
    expect(tbarEnd(0.9)).toBe('finish')
    expect(tbarEnd(0.1)).toBe('back')
    expect(tbarEnd(0)).toBe('back')
    expect(tbarEnd(0.5)).toBe('hold')
    expect(tbarEnd(0.11)).toBe('hold')
  })
})

describe('history', () => {
  it('lists redo steps furthest first, then undo steps newest first, each with its count', () => {
    const steps = vi.fn()
    const items = historyMenu(
      { undo: ['Move Cam', 'Add Cam'], redo: ['Hide Mic', 'Mute Mic'] },
      steps,
    ) as MenuItem[]
    const entries = items.filter((m): m is Entry => !('sep' in m))
    expect(entries.map((m) => m.label)).toEqual([
      'Redo: Mute Mic',
      'Redo: Hide Mic',
      'Move Cam',
      'Add Cam',
    ])
    expect(items.some((m) => 'sep' in m)).toBe(true)
    for (const e of entries) e.onSelect?.()
    expect(steps.mock.calls).toEqual([
      [true, 2],
      [true, 1],
      [false, 1],
      [false, 2],
    ])
    expect(entries[2]?.hint).toBe(shortcut('Z'))
    const empty = historyMenu({ undo: [], redo: [] }, steps) as Entry[]
    expect(empty).toHaveLength(1)
    expect(empty[0]?.disabled).toBe(true)
  })
})

describe('advanced audio', () => {
  it('says balance as left, centre or right', () => {
    expect(balanceLabel(0.5)).toBe('Centre')
    expect(balanceLabel(0)).toBe('L 100%')
    expect(balanceLabel(0.3)).toBe('L 40%')
    expect(balanceLabel(1)).toBe('R 100%')
    expect(balanceLabel(0.501)).toBe('Centre')
  })
})

describe('recording names', () => {
  it('fills OBS’s name pattern like OBS does', () => {
    const at = new Date(2026, 9, 7, 9, 5, 3)
    const s = { fps: 60, width: 1920, height: 1080 }
    expect(previewName('%CCYY-%MM-%DD %hh-%mm-%ss', s, at)).toBe('2026-10-07 09-05-03')
    expect(previewName('Show %YY%MM%DD %FPS %CRES 100%%', s, at)).toBe(
      'Show 261007 60 1920x1080 100%',
    )
    expect(previewName('%unknown stays', s, at)).toBe('%unknown stays')
  })
})

describe('stats', () => {
  it('works out bitrate, sizes, shares and how long a disk lasts', () => {
    expect(kbpsBetween(0, 750_000, 1000)).toBe(6000)
    expect(kbpsBetween(500, 100, 1000)).toBe(0)
    expect(kbpsBetween(0, 100, 0)).toBe(0)
    expect(sizeText(850)).toBe('850 MB')
    expect(sizeText(2048)).toBe('2.0 GB')
    expect(share(3, 3000)).toBe('3 (0.1%)')
    expect(share(0, 0)).toBe('0 (0.0%)')
    // 10 GB at 6 Mbps: about 3 h 58 min.
    expect(lastsFor(10 * 1024, 6000)).toBe('about 3 h 58 min')
    expect(lastsFor(100, 6000)).toBe('about 2 min')
    expect(lastsFor(100, 0)).toBeNull()
  })
})

describe('missing files', () => {
  it('names who uses a file and the file', () => {
    const m = {
      source: 'Logo',
      parent: null,
      kind: 'image_source',
      key: 'file',
      label: 'Image File',
      path: '/a/b/logo.png',
    }
    expect(ownerText(m)).toBe('Logo')
    expect(ownerText({ ...m, source: 'Mask', parent: 'Logo' })).toBe('Mask on Logo')
    expect(ownerText({ ...m, source: '', kind: 'obs_stinger_transition' })).toBe(
      'stinger transition',
    )
    expect(baseName('/a/b/logo.png')).toBe('logo.png')
    expect(baseName('C:\\x\\y.mp4')).toBe('y.mp4')
  })
})

describe('shortcuts', () => {
  it('offers every action OBS has, named for each scene, source, sound, filter and video', () => {
    const groups = shortcutGroups(
      [{ name: 'Gameplay' }],
      [{ scene: 'Gameplay', source: 'Camera' }],
      ['Mic'],
      [{ source: 'Mic', filter: 'Gate' }],
      ['Intro'],
      ['Cut', 'Fade 0.3s'],
    )
    const ids = groups.flatMap((g) => g.actions.map((a) => a.id))
    for (const id of [
      'go_live',
      'split_record',
      'transition',
      'quick:2',
      'scene:Gameplay',
      'show:Gameplay\nCamera',
      'hide:Gameplay\nCamera',
      'push_to_mute:Mic',
      'filter:Mic\nGate',
      'push_show:Gameplay\nCamera',
      'push_hide:Gameplay\nCamera',
      'push_filter_on:Mic\nGate',
      'push_filter_off:Mic\nGate',
      'performance_mode',
      'performance_mode_on',
      'performance_mode_off',
      'media_restart:Intro',
      'undo',
    ])
      expect(ids).toContain(id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('names the hold actions the way the engine parses them (scene, newline, source)', () => {
    const groups = shortcutGroups(
      [],
      [{ scene: 'Main', source: 'Cam' }],
      [],
      [{ source: 'Mic', filter: 'Gate' }],
      [],
      [],
    )
    const hold = groups.find((g) => g.title === 'Hold to show or hide')
    expect(hold?.actions.map((a) => a.label)).toEqual([
      'Hold to show Cam in Main',
      'Hold to hide Cam in Main',
    ])
    const filters = groups.find((g) => g.title === 'Hold a filter on or off')
    expect(filters?.actions.map((a) => a.id)).toEqual([
      'push_filter_on:Mic\nGate',
      'push_filter_off:Mic\nGate',
    ])
    // Nothing to hold when there are no sources: the groups are there, empty.
    const none = shortcutGroups([], [], [], [], [], [])
    expect(none.find((g) => g.title === 'Hold to show or hide')?.actions).toEqual([])
    expect(none.find((g) => g.title === 'Performance')?.actions).toHaveLength(3)
  })
})

describe('meter decay', () => {
  it('rises at once and falls no faster than the rate', () => {
    expect(decayed(-40, -10, DECAY.slow, 100)).toBe(-10)
    // Slow: 8.57 dB/s, so 100 ms falls 0.857 dB.
    expect(decayed(-10, -60, DECAY.slow, 100)).toBeCloseTo(-10.857, 3)
    expect(decayed(-10, -60, DECAY.fast, 1000)).toBeCloseTo(-33.53, 2)
    // Never below the new level.
    expect(decayed(-10, -12, DECAY.fast, 1000)).toBe(-12)
  })
})

describe('asking first', () => {
  it('asks before ending a stream by default, and the rest only when switched on', () => {
    expect(asksFirst('stream', true, null)).toBe('end')
    expect(asksFirst('stream', false, null)).toBeNull()
    expect(asksFirst('record', true, null)).toBeNull()
    const all = { confirm_go_live: true, confirm_end_stream: false, confirm_stop_record: true }
    const p = all as Parameters<typeof asksFirst>[2]
    expect(asksFirst('stream', false, p)).toBe('live')
    expect(asksFirst('stream', true, p)).toBeNull()
    expect(asksFirst('record', true, p)).toBe('record')
    // Starting a recording never asks.
    expect(asksFirst('record', false, p)).toBeNull()
  })
})

describe('turning the Studio off', () => {
  type Stats = NonNullable<Parameters<typeof turnOffAsk>[0]>
  const stream = (o: object) =>
    ({ active: true, reconnecting: false, error: null, ...o }) as Stats['stream']
  const record = { active: true } as Stats['record']

  it('asks only when it would end a stream or a recording, and says which', () => {
    expect(turnOffAsk(null)).toBeNull()
    expect(turnOffAsk({ stream: null, record: null })).toBeNull()
    expect(turnOffAsk({ stream: null, record: { active: false } as Stats['record'] })).toBeNull()
    expect(turnOffAsk({ stream: stream({}), record: null })?.text).toBe(
      'The stream ends for everyone watching.',
    )
    expect(turnOffAsk({ stream: null, record })?.text).toBe('The recording is saved and closed.')
    expect(turnOffAsk({ stream: stream({}), record })?.text).toMatch(/stream.*recording/)
  })

  it('counts a stream that is still connecting, not one that failed', () => {
    const connecting = stream({ active: false, reconnecting: true, error: 'Kick refused' })
    expect(turnOffAsk({ stream: connecting, record: null })).not.toBeNull()
    const failed = stream({ active: false, reconnecting: false, error: 'the encoder stopped' })
    expect(turnOffAsk({ stream: failed, record: null })).toBeNull()
  })
})

describe('the log', () => {
  const lines = [
    '2026-10-26T17:13:21Z  INFO ferrocast: Ferrocast starting',
    '2026-10-26T17:13:22Z  WARN libobs: [ coreaudio ]: device not found',
    '2026-10-26T17:13:23Z ERROR ferrocast_studio: encoder failed',
    "thread 'main' panicked at src/x.rs:1",
  ]
  it('tells problems from everyday lines', () => {
    expect(lines.map(levelOf)).toEqual(['info', 'warn', 'error', 'error'])
  })
  it('shows only problems, or lines holding the search', () => {
    expect(visibleLines(lines, 'problems', '')).toHaveLength(3)
    expect(visibleLines(lines, 'all', 'COREAUDIO')).toEqual([lines[1]])
    expect(visibleLines(lines, 'problems', 'starting')).toEqual([])
    expect(visibleLines(lines, 'all', '  ')).toHaveLength(4)
  })
})

describe('set up for me', () => {
  const canvas: [number, number] = [1920, 1080]
  it('gives a fast upload to one platform full 1080p60 within Twitch’s limit', () => {
    const r = recommend({ upload_kbps: 40000, platforms: ['twitch'], fps: 60, canvas })
    expect(r).toMatchObject({ video_kbps: 6000, scale: null, fps: 60 })
  })
  it('shares the upload between the platforms on', () => {
    const r = recommend({ upload_kbps: 12000, platforms: ['twitch', 'youtube'], fps: 60, canvas })
    // 12 Mbps × 0.75 / 2 = 4.5 Mbps each: 720p60.
    expect(r).toMatchObject({ video_kbps: 4500, scale: [1280, 720], fps: 60 })
    expect(r.why).toMatch(/shared by 2 platforms/)
  })
  it('drops to 30 fps rather than a blocky 60 on a slow upload, and says so', () => {
    const r = recommend({ upload_kbps: 3000, platforms: ['youtube'], fps: 60, canvas })
    expect(r).toMatchObject({ video_kbps: 2000, scale: [854, 480], fps: 30 })
    expect(r.why).toMatch(/wired connection/)
  })
  it('keeps Kick under 8 Mbps and never sends bigger than the canvas', () => {
    const r = recommend({ upload_kbps: 100000, platforms: ['kick'], fps: 30, canvas: [1280, 720] })
    expect(r).toMatchObject({ video_kbps: 8000, scale: null, fps: 30 })
  })
})

describe('what lies over the preview', () => {
  const place = (el: HTMLElement, x: number, y: number, w: number, h: number) => {
    el.getBoundingClientRect = () => new DOMRect(x, y, w, h)
    document.body.append(el)
    return el
  }
  it('menus and panels become holes from the box, the rest of it still shows', () => {
    document.body.innerHTML = ''
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    menu.style.borderTopLeftRadius = '10px'
    place(menu, 300, 150, 200, 400)
    const panel = document.createElement('aside')
    panel.dataset.overPreview = ''
    place(panel, 900, 0, 440, 800)
    const away = document.createElement('div')
    away.setAttribute('role', 'listbox')
    place(away, 0, 700, 50, 50)
    expect(overPreview(new DOMRect(100, 100, 1000, 500), 0)).toEqual([
      { x: 199, y: 49, w: 202, h: 402, r: 11 },
      { x: 799, y: -101, w: 442, h: 802, r: 0 },
    ])
  })
  it('never sends more holes than the app takes; guide lines give way to menus and panels', () => {
    document.body.innerHTML = ''
    // A menu and a panel (the ones that matter), under a crowd of guide and handle holes.
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    place(menu, 10, 10, 100, 100)
    for (let i = 0; i < 90; i++) {
      const g = document.createElement('span')
      g.dataset.overPreview = ''
      g.dataset.guideHole = ''
      place(g, 200 + i, 50, 2, 40)
    }
    const holes = overPreview(new DOMRect(0, 0, 1000, 600), 0)
    expect(holes).not.toBeNull()
    expect(holes!.length).toBeLessThanOrEqual(MAX_SENT_HOLES)
    expect(holes![0]).toMatchObject({ x: 9, y: 9, w: 102, h: 102 }) // the menu is first and kept
  })
  it('a modal dialog counts by its panel, not its full-window box', () => {
    document.body.innerHTML = ''
    const dialog = document.createElement('dialog')
    dialog.dataset.overPreview = ''
    place(dialog, 0, 0, 2000, 1200)
    expect(overPreview(new DOMRect(100, 100, 1000, 500), 0)).toEqual([])
  })
  it('nothing over it: no holes; a panel being dragged or too many: hidden', () => {
    document.body.innerHTML = ''
    expect(overPreview(new DOMRect(0, 0, 100, 100))).toEqual([])
    for (let i = 0; i < 17; i++) {
      const m = document.createElement('div')
      m.setAttribute('role', 'menu')
      place(m, i, i, 10, 10)
    }
    expect(overPreview(new DOMRect(0, 0, 100, 100))).toBeNull()
    document.body.innerHTML = ''
    document.body.dataset.dockDrag = '1'
    expect(overPreview(new DOMRect(0, 0, 100, 100))).toBeNull()
    delete document.body.dataset.dockDrag
  })
  it('ignores visibility:hidden overlays and collapses >85% cover into one full-stage hole', () => {
    document.body.innerHTML = ''
    const hidden = document.createElement('div')
    hidden.setAttribute('role', 'menu')
    hidden.style.visibility = 'hidden'
    place(hidden, 20, 20, 120, 120)
    expect(overPreview(new DOMRect(0, 0, 1000, 500), 0)).toEqual([])

    document.body.innerHTML = ''
    const huge = document.createElement('aside')
    huge.dataset.overPreview = ''
    place(huge, 40, 20, 950, 480)
    expect(overPreview(new DOMRect(0, 0, 1000, 500), 10)).toEqual([
      { x: -10, y: -10, w: 1020, h: 520, r: 0 },
    ])
  })
})

describe('files dropped on the Studio', () => {
  it('pictures become Image sources, videos and sounds Media Sources, named after the file', () => {
    expect(sourceFor('/Users/me/Pictures/Logo.PNG')).toEqual({
      kind: 'image_source',
      name: 'Logo',
      settings: { file: '/Users/me/Pictures/Logo.PNG' },
    })
    expect(sourceFor('C:\\clips\\intro.final.mp4')).toEqual({
      kind: 'ffmpeg_source',
      name: 'intro.final',
      settings: { local_file: 'C:\\clips\\intro.final.mp4', is_local_file: true },
    })
    expect(sourceFor('/a/song.flac')?.kind).toBe('ffmpeg_source')
    expect(sourceFor('/a/anim.gif')?.kind).toBe('image_source')
  })
  it('other files make nothing', () => {
    expect(sourceFor('/a/notes.txt')).toBeNull()
    expect(sourceFor('/a/folder')).toBeNull()
  })
})

describe('going live without stream info', () => {
  it('asks only when no title or category is set anywhere', () => {
    expect(hasStreamInfo(null)).toBe(false)
    expect(hasStreamInfo({})).toBe(false)
    expect(hasStreamInfo({ title: '   ', tags: ['x'] })).toBe(false)
    expect(hasStreamInfo({ title: 'Ranked grind' })).toBe(true)
    expect(hasStreamInfo({ category: { id: '1', name: 'Valorant' } as never })).toBe(true)
    expect(hasStreamInfo({ per: { youtube: { title: 'Only here' } } })).toBe(true)
  })
})

describe('the top layer (Downstream Keyer, built in)', () => {
  it('“Show over every scene” ticks the top layer and takes it off again', () => {
    const set = vi.fn()
    const off = topLayerItem('Logo', null, set) as Entry
    expect(off.label).toBe('Show over every scene')
    expect(off.checked).toBe(false)
    off.onSelect?.()
    expect(set).toHaveBeenLastCalledWith('Logo')
    const on = topLayerItem('Logo', 'Logo', set) as Entry
    expect(on.checked).toBe(true)
    on.onSelect?.()
    expect(set).toHaveBeenLastCalledWith(null)
    // Another scene is the top layer: this one takes its place.
    const other = topLayerItem('Frame', 'Logo', set) as Entry
    expect(other.checked).toBe(false)
    other.onSelect?.()
    expect(set).toHaveBeenLastCalledWith('Frame')
  })
})

describe('Freeze (built in)', () => {
  it('is among the filters, by either name', () => {
    expect(FILTER_OF.ferrocast_freeze?.label).toBe('Freeze')
    expect(FILTER_OF.freeze_filter?.label).toBe('Freeze')
  })
})

describe('Video delay (built in)', () => {
  it("is among the filters, under OBS's two names as well", () => {
    for (const k of ['ferrocast_video_delay', 'gpu_delay', 'async_delay_filter']) {
      expect(FILTER_OF[k]?.label).toBe('Video delay')
    }
    expect(NO_FORM.has('ferrocast_video_delay')).toBe(false)
  })
})

describe('Source Clone (built in)', () => {
  it('is among the sources, picked from a list like a camera', () => {
    const copy = KIND_GROUPS.flatMap((g) => g.entries).find((e) => e.key === 'clone')
    expect(copy?.kinds).toEqual(['ferrocast_clone', 'source-clone'])
    expect(copy?.device).toEqual(['clone'])
  })

  it('picks from every source, then the scenes but the one it goes into', () => {
    expect(cloneChoices(['Cam', 'Game'], ['Main', 'BRB'], 'Main')).toEqual(['Cam', 'Game', 'BRB'])
    expect(cloneChoices([], ['Main'], 'Main')).toEqual([])
    expect(cloneChoices(['Cam'], [], 'Main')).toEqual(['Cam'])
  })
})

describe('filters with nothing to set', () => {
  it('Freeze is only its row: no body saying “No options”, no Reset', () => {
    expect(NO_FORM.has('ferrocast_freeze')).toBe(true)
    expect(NO_FORM.has('freeze_filter')).toBe(true)
    expect(NO_FORM.has('chroma_key_filter_v2')).toBe(false)
  })
})

describe('the effects gallery (Shaderfilter, built in)', () => {
  it('“Effects” starts on a ready-made look, not an empty shader', () => {
    const fx = FILTER_OF.ferrocast_shader
    expect(fx?.label).toBe('Effects')
    expect(fx?.settings).toEqual({ preset: 'crt', param1: 0.6, param2: 0.5 })
  })
})

describe('Countdown (built in)', () => {
  it('is among the sources to build', () => {
    const build = KIND_GROUPS.find((g) => g.label === 'Build')
    const timer = build?.entries.find((e) => e.key === 'countdown')
    expect(timer?.kinds).toEqual(['ferrocast_countdown'])
    expect(timer?.label).toBe('Countdown')
  })
})

describe('Sound bars (built in)', () => {
  it('are among the sources to build', () => {
    const build = KIND_GROUPS.find((g) => g.label === 'Build')
    expect(build?.entries.find((e) => e.key === 'bars')?.kinds).toEqual(['ferrocast_visualizer'])
  })
})

describe('Instant replay (built in)', () => {
  it('is among the media sources', () => {
    const media = KIND_GROUPS.find((g) => g.label === 'Media')
    expect(media?.entries.find((e) => e.key === 'replay')?.kinds).toEqual(['ferrocast_replay'])
  })
})

describe('Web text (built in)', () => {
  it('is among the sources to build', () => {
    const build = KIND_GROUPS.find((g) => g.label === 'Build')
    expect(build?.entries.find((e) => e.key === 'webtext')?.kinds).toEqual(['ferrocast_web_text'])
  })
})

describe('Keys on screen (built in)', () => {
  it('is among the sources to build', () => {
    const build = KIND_GROUPS.find((g) => g.label === 'Build')
    expect(build?.entries.find((e) => e.key === 'inputs')?.kinds).toEqual(['ferrocast_inputs'])
  })
})

describe('virtualCameraAvailable', () => {
  it('trusts the engine flag even when controlling from another OS', () => {
    expect(virtualCameraAvailable(false, false)).toBe(false)
    expect(virtualCameraAvailable(true, true)).toBe(true)
  })

  it('falls back to local-Mac detection when an older engine omits the flag', () => {
    expect(virtualCameraAvailable(undefined, true)).toBe(false)
    expect(virtualCameraAvailable(undefined, false)).toBe(true)
  })
})
