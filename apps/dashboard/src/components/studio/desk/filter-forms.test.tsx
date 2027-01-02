import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { type EngineOption } from '@ferrocast/api'
import {
  CaptureForm,
  FilterForm,
  chromaFromGrey,
  clampEdges,
  colourAt,
  edgesOf,
  hasMore,
  safeSimilarity,
  startingSimilarity,
} from './filter-forms'
import { RowLook, shownNumber, storedNumber } from './options'
import { DeskProvider, FILTER_OF, type Desk } from './common'
import { bytes } from './kind-settings'
import { recordSizes, sizeText } from './settings'

const size = { w: 2560, h: 1440 }

describe('crop edges', () => {
  it('reads a relative crop as its four edges', () => {
    expect(edgesOf({ relative: true, left: 28, top: 187, right: 0, bottom: 4 }, size)).toEqual({
      l: 28,
      t: 187,
      r: 0,
      b: 4,
    })
  })

  it("reads OBS's absolute crop (a box) as the edges it leaves", () => {
    // Left 100, top 50, then a 2000 × 1000 box: 460 off the right, 390 off the bottom.
    expect(edgesOf({ relative: false, left: 100, top: 50, cx: 2000, cy: 1000 }, size)).toEqual({
      l: 100,
      t: 50,
      r: 460,
      b: 390,
    })
    // A width or height of 0 keeps the rest of the picture.
    expect(edgesOf({ relative: false, left: 10, top: 0, cx: 0, cy: 0 }, size)).toEqual({
      l: 10,
      t: 0,
      r: 0,
      b: 0,
    })
  })

  it('treats missing and negative numbers as no crop', () => {
    expect(edgesOf({ left: -40, top: 'x' }, size)).toEqual({ l: 0, t: 0, r: 0, b: 0 })
  })

  it('always keeps some picture', () => {
    const c = clampEdges({ l: 2000, t: 0, r: 2000, b: 5000 }, size)
    expect(size.w - c.l - c.r).toBeGreaterThanOrEqual(16)
    expect(size.h - c.t - c.b).toBeGreaterThanOrEqual(16)
    expect(c.l).toBe(2000)
  })
})

describe('recording sizes', () => {
  it('works out sizes a minute from the settings', () => {
    const s = recordSizes({ video_kbps: 6000, audio_kbps: 160, width: 2560, height: 1440, fps: 60 })
    expect(Math.round(s.stream)).toBe(46)
    expect(Math.round(s.high)).toBe(299)
    expect(Math.round(s.lossless[0])).toBe(995)
    expect(Math.round(s.lossless[1])).toBe(2986)
  })

  it('grows with the picture', () => {
    const small = recordSizes({
      video_kbps: 6000,
      audio_kbps: 160,
      width: 1280,
      height: 720,
      fps: 30,
    })
    expect(small.high * 8).toBeCloseTo(
      recordSizes({ video_kbps: 6000, audio_kbps: 160, width: 2560, height: 1440, fps: 60 }).high,
    )
  })
})

describe('size text', () => {
  it('reads plainly', () => {
    expect(sizeText(46.2)).toBe('46 MB')
    expect(sizeText(298.6)).toBe('300 MB')
    expect(sizeText(995.3)).toBe('1 GB')
    expect(sizeText(2986)).toBe('3 GB')
    expect(sizeText(2772)).toBe('2.8 GB')
    expect(sizeText(59720)).toBe('60 GB')
  })
})

const opt = (
  o: Partial<EngineOption> & { key: string; kind: EngineOption['kind'] },
): EngineOption => ({
  label: o.key,
  help: '',
  visible: true,
  enabled: true,
  min: null,
  max: null,
  step: null,
  slider: false,
  suffix: '',
  choices: [],
  values: [],
  group: [],
  ...o,
})

const captureForm = [
  opt({
    key: 'type',
    kind: 'list',
    choices: ['Display Capture', 'Window Capture', 'Application Capture'],
    values: [0, 1, 2],
  }),
  opt({
    key: 'display',
    kind: 'list',
    choices: ['BenQ'],
    values: [1],
    shown_when: { key: 'type', values: [0, 2] },
  }),
  opt({
    key: 'window',
    kind: 'list',
    choices: ['Chrome'],
    values: [7],
    shown_when: { key: 'type', values: [1] },
  }),
  opt({
    key: 'application',
    kind: 'list',
    choices: ['Chrome'],
    values: ['com.google.Chrome'],
    shown_when: { key: 'type', values: [2] },
  }),
  opt({ key: 'show_cursor', kind: 'bool' }),
  opt({ key: 'exclude_apps', kind: 'editable_list', shown_when: { key: 'type', values: [0] } }),
]

const drawn = (type: number) =>
  renderToStaticMarkup(
    createElement(CaptureForm, { opts: captureForm, values: { type }, onChange: () => {} }),
  )

describe('screen capture form', () => {
  it('shows the three ways as buttons, the picked one checked', () => {
    const html = drawn(1)
    expect(html.match(/role="radio"/g)).toHaveLength(3)
    expect(html).toMatch(/aria-checked="true"[^>]*>.*?One window/)
  })

  it('shows only the picker the way needs', () => {
    expect(drawn(1)).toContain('>Window<')
    expect(drawn(1)).not.toContain('>Screen<')
    expect(drawn(1)).not.toContain('>App<')
    expect(drawn(0)).toContain('>Screen<')
    expect(drawn(0)).not.toContain('>Window<')
    expect(drawn(2)).toContain('>Screen<')
    expect(drawn(2)).toContain('>App<')
    for (const t of [0, 1, 2]) expect(drawn(t)).toContain('Show cursor')
  })
})

describe('colour picked off the picture', () => {
  // A 3 × 3 picture: green all round, one white pixel of noise in the middle.
  const px = new Uint8ClampedArray(3 * 3 * 4)
  for (let i = 0; i < 9; i++) px.set(i === 4 ? [255, 255, 255, 255] : [0, 180, 60, 255], i * 4)

  it('averages the pixels round the click', () => {
    // (8 × green + white) / 9.
    expect(colourAt(px, 3, 3, 0.5, 0.5)).toBe('#1cbc52')
  })

  it('stays inside the picture at its edges', () => {
    expect(colourAt(px, 3, 3, 0, 0)).toMatch(/^#[0-9a-f]{6}$/)
    expect(colourAt(px, 3, 3, 1, 1)).toMatch(/^#[0-9a-f]{6}$/)
  })
})

describe('numbers as percentages', () => {
  const similarity = opt({
    key: 'similarity',
    kind: 'int',
    min: 1,
    max: 1000,
    step: 1,
    slider: true,
  })
  const contrast = opt({
    key: 'contrast',
    kind: 'float',
    min: -4,
    max: 4,
    step: 0.01,
    slider: true,
  })
  const opacity = opt({ key: 'opacity', kind: 'float', min: 0, max: 1, step: 0.0001, slider: true })
  const gain = opt({
    key: 'db',
    kind: 'float',
    min: -30,
    max: 30,
    step: 0.1,
    slider: true,
    suffix: ' dB',
  })

  it('shows a range without a unit as a share of it', () => {
    expect(shownNumber(similarity, 400)).toBe(40)
    expect(shownNumber(opacity, 1)).toBe(100)
    expect(shownNumber(contrast, 0)).toBe(0)
    expect(shownNumber(contrast, -4)).toBe(-100)
    expect(shownNumber(contrast, 2)).toBe(50)
  })

  it('keeps a number with a unit as it is', () => {
    expect(shownNumber(gain, -6.5)).toBe(-6.5)
    expect(storedNumber(gain, 99)).toBe(30)
  })

  it('goes back to OBS values on their steps, inside the range', () => {
    expect(storedNumber(similarity, 40)).toBe(401)
    expect(storedNumber(similarity, 0)).toBe(1)
    expect(storedNumber(similarity, 250)).toBe(1000)
    expect(storedNumber(contrast, 50)).toBeCloseTo(2)
    expect(storedNumber(contrast, -25)).toBeCloseTo(-1)
    expect(storedNumber(opacity, 75)).toBeCloseTo(0.75)
  })
})

describe('green screen strength and greys', () => {
  it('measures how far a key colour is from grey', () => {
    expect(chromaFromGrey('#00ff00')).toBeCloseTo(0.523, 2)
    expect(chromaFromGrey('#0099ff')).toBeCloseTo(0.366, 2)
    expect(chromaFromGrey('#91ff3d')).toBeCloseTo(0.331, 2)
    expect(chromaFromGrey('#808080')).toBeCloseTo(0, 2)
  })

  it('picks a strength that keeps black, white and greys', () => {
    // A lime green screen: OBS's 400 would take greys (0.331 < 0.4).
    expect(safeSimilarity('#91ff3d')).toBe(232)
    expect(safeSimilarity('#0099ff')).toBe(256)
    // Never above OBS's default, never so low it removes nothing.
    expect(safeSimilarity('#00ff00')).toBe(366)
    expect(safeSimilarity('#7f8080')).toBe(40)
  })
})

describe('each key colour starts at its own strength', () => {
  it('green at OBS 40%, blue and picked colours lower', () => {
    expect(startingSimilarity('#00ff00')).toBe(400)
    expect(startingSimilarity('#0099ff')).toBe(256)
    expect(startingSimilarity('#91ff3d')).toBe(232)
  })
})

describe('screen capture in the drawer (design A)', () => {
  const lined = (values: Record<string, unknown>) =>
    renderToStaticMarkup(
      createElement(
        RowLook.Provider,
        { value: 'lined' },
        createElement(CaptureForm, { opts: captureForm, values, onChange: () => {} }),
      ),
    )

  it('leaves apps out of a whole screen, named as people know them', () => {
    const html = lined({ type: 0, exclude_apps: ['com.google.Chrome'] })
    expect(html).toContain('>Leave out<')
    expect(html).toContain('>Chrome<')
    expect(html).toContain('aria-label="Show Chrome again"')
    // An app already left out isn't offered again.
    expect(html).not.toMatch(/<option value="com.google.Chrome">/)
  })

  it('has no Leave out for one window', () => {
    expect(lined({ type: 1 })).not.toContain('>Leave out<')
  })
})

describe('a file size as people read it', () => {
  it('rounds to the unit that fits', () => {
    expect(bytes(512)).toBe('512 B')
    expect(bytes(48_200_000)).toBe('48 MB')
    expect(bytes(1_234_000_000)).toBe('1.2 GB')
  })
})

describe('expander presets/detector and upward compressor knee controls', () => {
  let root: Root | null = null
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    document.body.innerHTML = ''
  })

  const expanderOpts: EngineOption[] = [
    opt({
      key: 'presets',
      label: 'Preset',
      kind: 'list',
      choices: ['Expander', 'Gate'],
      values: ['expander', 'gate'],
    }),
    opt({
      key: 'ratio',
      label: 'Ratio',
      kind: 'float',
      min: 1,
      max: 20,
      step: 0.1,
      slider: true,
      suffix: ':1',
    }),
    opt({
      key: 'threshold',
      label: 'Threshold',
      kind: 'float',
      min: -60,
      max: 0,
      step: 0.1,
      slider: true,
      suffix: ' dB',
    }),
    opt({ key: 'attack_time', label: 'Attack', kind: 'int', min: 1, max: 100, suffix: ' ms' }),
    opt({ key: 'release_time', label: 'Release', kind: 'int', min: 1, max: 1000, suffix: ' ms' }),
    opt({
      key: 'output_gain',
      label: 'Volume after',
      kind: 'float',
      min: -32,
      max: 32,
      step: 0.1,
      slider: true,
      suffix: ' dB',
    }),
    opt({
      key: 'detector',
      label: 'Detection',
      kind: 'list',
      choices: ['RMS', 'Peak'],
      values: ['RMS', 'peak'],
    }),
  ]

  const upwardOpts: EngineOption[] = [
    opt({
      key: 'ratio',
      label: 'Ratio',
      kind: 'float',
      min: 0,
      max: 1,
      step: 0.01,
      slider: true,
      suffix: ':1',
    }),
    opt({
      key: 'threshold',
      label: 'Threshold',
      kind: 'float',
      min: -60,
      max: 0,
      step: 0.1,
      slider: true,
      suffix: ' dB',
    }),
    opt({ key: 'attack_time', label: 'Attack', kind: 'int', min: 1, max: 100, suffix: ' ms' }),
    opt({ key: 'release_time', label: 'Release', kind: 'int', min: 1, max: 1000, suffix: ' ms' }),
    opt({
      key: 'output_gain',
      label: 'Volume after',
      kind: 'float',
      min: -32,
      max: 32,
      step: 0.1,
      slider: true,
      suffix: ' dB',
    }),
    opt({
      key: 'knee_width',
      label: 'Knee width',
      kind: 'float',
      min: 0,
      max: 20,
      step: 0.5,
      slider: true,
      suffix: ' dB',
    }),
  ]

  it('shows expander Preset and Detection immediately, applies OBS Gate curve, and matches detector case-insensitively', async () => {
    expect(hasMore('expander_filter')).toBe(true)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const changes: [string, unknown][] = []
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="expander_filter"
            source="Mic"
            opts={expanderOpts}
            values={{ detector: 'rms' }}
            onChange={(k, v) => changes.push([k, v])}
          />
        </RowLook.Provider>,
      ),
    )

    // Preset and Detection render as segmented radiogroups with defaults/case-insensitive match.
    const expRadio = host.querySelector(
      '[role="radiogroup"][aria-label="Preset"] button[role="radio"][title="Expander"]',
    ) as HTMLButtonElement
    const gateRadio = host.querySelector(
      '[role="radiogroup"][aria-label="Preset"] button[role="radio"][title="Gate"]',
    ) as HTMLButtonElement
    const rmsRadio = host.querySelector(
      '[role="radiogroup"][aria-label="Detection"] button[role="radio"][title="RMS"]',
    ) as HTMLButtonElement
    const peakRadio = host.querySelector(
      '[role="radiogroup"][aria-label="Detection"] button[role="radio"][title="Peak"]',
    ) as HTMLButtonElement
    expect(expRadio.getAttribute('aria-checked')).toBe('true')
    expect(rmsRadio.getAttribute('aria-checked')).toBe('true')
    // Timings stay hidden until More is opened.
    expect(host.textContent).not.toContain('Attack')

    await act(async () => gateRadio.click())
    expect(changes).toEqual([
      ['presets', 'gate'],
      ['ratio', 10],
      ['release_time', 125],
    ])

    changes.length = 0
    await act(async () => peakRadio.click())
    expect(changes).toEqual([['detector', 'peak']])
  })

  it('shows upward compressor Soft knee immediately with 10 dB default and timings under More', async () => {
    expect(hasMore('upward_compressor_filter')).toBe(true)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const onChange = vi.fn()
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="upward_compressor_filter"
            source="Mic"
            opts={upwardOpts}
            values={{}}
            onChange={onChange}
          />
        </RowLook.Provider>,
      ),
    )

    const kneeSlider = host.querySelector(
      'input[type="range"][aria-label="Soft knee"]',
    ) as HTMLInputElement
    expect(kneeSlider).not.toBeNull()
    expect(kneeSlider.value).toBe('10')
    expect(host.textContent).not.toContain('Attack')

    // With more=true, Attack/Release/Boost after appear.
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="upward_compressor_filter"
            source="Mic"
            opts={upwardOpts}
            values={{ knee_width: 6 }}
            more
            onChange={onChange}
          />
        </RowLook.Provider>,
      ),
    )
    expect(host.textContent).toContain('Attack')
    expect(host.textContent).toContain('Release')
    expect(host.textContent).toContain('Boost after')
  })

  it('shows compressor Duck under select with (i) tip, lists other audio sources, and writes sidechain_source', async () => {
    expect(hasMore('compressor_filter')).toBe(true)
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const changes: [string, unknown][] = []
    const compOpts: EngineOption[] = [
      opt({
        key: 'ratio',
        label: 'Ratio',
        kind: 'float',
        min: 1,
        max: 32,
        step: 0.5,
        slider: true,
        suffix: ':1',
      }),
      opt({
        key: 'threshold',
        label: 'Threshold',
        kind: 'float',
        min: -60,
        max: 0,
        step: 0.1,
        slider: true,
        suffix: ' dB',
      }),
      opt({
        key: 'attack_time',
        label: 'Attack',
        kind: 'int',
        min: 1,
        max: 500,
        step: 1,
        suffix: ' ms',
      }),
      opt({
        key: 'release_time',
        label: 'Release',
        kind: 'int',
        min: 1,
        max: 1000,
        step: 1,
        suffix: ' ms',
      }),
      opt({
        key: 'output_gain',
        label: 'Volume after',
        kind: 'float',
        min: -32,
        max: 32,
        step: 0.1,
        slider: true,
        suffix: ' dB',
      }),
      opt({
        key: 'sidechain_source',
        label: 'Duck under',
        kind: 'list',
        choices: ['None', 'Mic/Aux'],
        values: ['none', 'Mic/Aux'],
        help: 'Lower this sound while another source plays, like your mic.',
      }),
    ]
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="compressor_filter"
            source="Music"
            opts={compOpts}
            values={{}}
            onChange={(k, v) => changes.push([k, v])}
          />
        </RowLook.Provider>,
      ),
    )

    // Always a <select> (never flips to segmented radio buttons even with only 1 other audio source).
    const select = host.querySelector('select') as HTMLSelectElement
    expect(select).not.toBeNull()
    expect(Array.from(select.options).map((o) => o.text)).toEqual(['None', 'Mic/Aux'])
    expect(select.value).toBe('0')
    expect(host.querySelector('button[aria-label="About duck under"]')).not.toBeNull()
    // Timings stay hidden behind More.
    expect(host.textContent).not.toContain('Attack')

    // Choosing Mic/Aux writes sidechain_source='Mic/Aux'; switching back writes 'none'.
    const setValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
    await act(async () => {
      setValue.call(select, '1')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(changes).toEqual([['sidechain_source', 'Mic/Aux']])

    changes.length = 0
    await act(async () => {
      setValue.call(select, '0')
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(changes).toEqual([['sidechain_source', 'none']])

    // With more=true, Attack/Release/Boost after appear.
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="compressor_filter"
            source="Music"
            opts={compOpts}
            values={{ sidechain_source: 'Mic/Aux' }}
            more
            onChange={(k, v) => changes.push([k, v])}
          />
        </RowLook.Provider>,
      ),
    )
    expect(host.textContent).toContain('Attack')
    expect(host.textContent).toContain('Release')
    expect(host.textContent).toContain('Boost after')
    expect((host.querySelector('select') as HTMLSelectElement).value).toBe('1')
  })

  it('merges live desk audio sources (excluding self) and labels a missing saved sidechain source', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const desk = {
      audio: {
        data: [
          { name: 'Music', kind: 'ffmpeg_source' },
          { name: 'Mic/Aux', kind: 'coreaudio_input_capture' },
          { name: 'Discord', kind: 'sck_audio_capture' },
        ],
      },
    } as unknown as Desk
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <DeskProvider value={desk}>
          <RowLook.Provider value="inset">
            <FilterForm
              kind="compressor_filter"
              source="Music"
              opts={[
                opt({
                  key: 'threshold',
                  label: 'Threshold',
                  kind: 'float',
                  min: -60,
                  max: 0,
                  step: 0.1,
                  slider: true,
                  suffix: ' dB',
                }),
                opt({
                  key: 'ratio',
                  label: 'Ratio',
                  kind: 'float',
                  min: 1,
                  max: 32,
                  step: 0.5,
                  slider: true,
                  suffix: ':1',
                }),
              ]}
              values={{ sidechain_source: 'OldMic' }}
              onChange={vi.fn()}
            />
          </RowLook.Provider>
        </DeskProvider>,
      ),
    )

    const select = host.querySelector('select') as HTMLSelectElement
    expect(select).not.toBeNull()
    expect(Array.from(select.options).map((o) => o.text)).toEqual([
      'None',
      'Mic/Aux',
      'Discord',
      'OldMic (missing)',
    ])
    expect(select.value).toBe('3')
  })

  it('exposes Auto-frame filter metadata and renders sliders plus Frame two people switch', async () => {
    expect(FILTER_OF.ferrocast_auto_frame?.label).toBe('Auto-frame')
    expect(FILTER_OF.ferrocast_auto_frame?.help).toBe('Keeps your face centred as you move.')
    expect(hasMore('ferrocast_auto_frame')).toBe(false)

    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const changes: [string, unknown][] = []
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="ferrocast_auto_frame"
            source="Webcam"
            opts={[]}
            values={{ zoom: Number.NaN }}
            onChange={(k, v) => changes.push([k, v])}
          />
        </RowLook.Provider>,
      ),
    )

    const zoom = host.querySelector('input[type="range"][aria-label="Zoom"]') as HTMLInputElement
    const speed = host.querySelector(
      'input[type="range"][aria-label="Tracking speed"]',
    ) as HTMLInputElement
    const headroom = host.querySelector(
      'input[type="range"][aria-label="Headroom"]',
    ) as HTMLInputElement
    const deadzone = host.querySelector(
      'input[type="range"][aria-label="Deadzone"]',
    ) as HTMLInputElement
    const multiSwitch = host.querySelector(
      'button[role="switch"][aria-label="Frame two people"]',
    ) as HTMLButtonElement
    expect(zoom).not.toBeNull()
    expect(speed).not.toBeNull()
    expect(headroom).not.toBeNull()
    expect(deadzone).not.toBeNull()
    expect(multiSwitch).not.toBeNull()
    expect(zoom.value).toBe('1.35')
    expect(speed.value).toBe('0.25')
    expect(headroom.value).toBe('0.08')
    expect(deadzone.value).toBe('0.04')
    expect(multiSwitch.getAttribute('aria-checked')).toBe('true')
    expect(host.querySelector('button[aria-label="About frame two people"]')).not.toBeNull()

    const setRange = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
    await act(async () => {
      setRange.call(zoom, '1.6')
      zoom.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      multiSwitch.click()
    })
    expect(changes).toEqual([
      ['zoom', 1.6],
      ['multi_person', false],
    ])

    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="ferrocast_auto_frame"
            source="Webcam"
            opts={[
              opt({
                key: 'multi_person',
                label: 'Frame two people',
                kind: 'bool',
                help: 'Widen smoothly when a second person joins the shot.',
                default: true,
              }),
            ]}
            values={{ multi_person: false }}
            onChange={(k, v) => changes.push([k, v])}
          />
        </RowLook.Provider>,
      ),
    )
    const updatedSwitch = host.querySelector(
      'button[role="switch"][aria-label="Frame two people"]',
    ) as HTMLButtonElement
    expect(updatedSwitch.getAttribute('aria-checked')).toBe('false')
  })

  it('hides compressor Voice only even under More when Duck under is None and resets it on None', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const changes: [string, unknown][] = []
    const compOpts: EngineOption[] = [
      opt({
        key: 'ratio',
        label: 'Ratio',
        kind: 'float',
        min: 1,
        max: 32,
        step: 0.5,
        slider: true,
        suffix: ':1',
      }),
      opt({
        key: 'threshold',
        label: 'Threshold',
        kind: 'float',
        min: -60,
        max: 0,
        step: 0.1,
        slider: true,
        suffix: ' dB',
      }),
      opt({
        key: 'sidechain_source',
        label: 'Sidechain',
        kind: 'list',
        choices: ['None', 'Mic'],
        values: ['none', 'Mic'],
        default: 'none',
      }),
      opt({
        key: 'voice_only',
        label: 'Voice only',
        kind: 'bool',
        default: false,
      }),
    ]
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    // Self-compressor with more=true: Voice only must NOT appear under More.
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="compressor_filter"
            source="Music"
            opts={compOpts}
            values={{ sidechain_source: 'none', voice_only: true }}
            more
            onChange={(k, v) => changes.push([k, v])}
          />
        </RowLook.Provider>,
      ),
    )
    expect(host.textContent).not.toContain('Voice only')

    // When ducking under Mic with voice_only=true, switching back to None clears voice_only=false.
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="compressor_filter"
            source="Music"
            opts={compOpts}
            values={{ sidechain_source: 'Mic', voice_only: true }}
            onChange={(k, v) => changes.push([k, v])}
          />
        </RowLook.Provider>,
      ),
    )
    expect(host.textContent).toContain('Voice only')
    const select = host.querySelector('select') as HTMLSelectElement
    await act(async () => {
      select.value = 'none'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(changes).toEqual([
      ['sidechain_source', 'none'],
      ['voice_only', false],
    ])
  })

  it('rounds IEEE-754 step and f32 widening noise in storedNumber/shownNumber and clamps AutoFrameForm values', async () => {
    const zoomOpt = opt({
      key: 'zoom',
      kind: 'float',
      min: 1,
      max: 2,
      step: 0.05,
      slider: true,
      suffix: 'x',
      default: 1.35,
    })
    // 28 * 0.05 = 1.4000000000000001 in raw IEEE-754; must round cleanly to 1.4.
    expect(String(storedNumber(zoomOpt, 1.4))).toBe('1.4')
    expect(String(shownNumber(zoomOpt, 1.4000000000000001))).toBe('1.4')
    expect(String(shownNumber(zoomOpt, 1.350000023841858))).toBe('1.35')

    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const host = document.body.appendChild(document.createElement('div'))
    root = createRoot(host)
    await act(async () =>
      root!.render(
        <RowLook.Provider value="inset">
          <FilterForm
            kind="ferrocast_auto_frame"
            source="Webcam"
            opts={[
              // Partial opt omitting min/max/step/default must fall back to AUTO_FRAME_DEFAULTS.
              opt({ key: 'zoom', kind: 'float', min: null, max: null, step: null }),
            ]}
            values={{ zoom: 99, speed: -5, headroom: 2.0, deadzone: -1.0 }}
            onChange={vi.fn()}
          />
        </RowLook.Provider>,
      ),
    )

    const zoom = host.querySelector('input[type="range"][aria-label="Zoom"]') as HTMLInputElement
    const speed = host.querySelector(
      'input[type="range"][aria-label="Tracking speed"]',
    ) as HTMLInputElement
    const headroom = host.querySelector(
      'input[type="range"][aria-label="Headroom"]',
    ) as HTMLInputElement
    const deadzone = host.querySelector(
      'input[type="range"][aria-label="Deadzone"]',
    ) as HTMLInputElement
    expect(zoom.min).toBe('1')
    expect(zoom.max).toBe('2')
    expect(zoom.step).toBe('0.05')
    expect(zoom.value).toBe('2')
    expect(speed.value).toBe('0.05')
    expect(headroom.value).toBe('0.2')
    expect(deadzone.value).toBe('0')
  })

  it('registers De-esser and Studio key light in FILTER_OF with simple main controls', () => {
    expect(FILTER_OF['ferrocast_deesser']?.label).toBe('De-esser')
    expect(FILTER_OF['ferrocast_deesser']?.audio).toBe(true)
    expect(FILTER_OF['ferrocast_key_light']?.label).toBe('Studio key light')
    expect(FILTER_OF['ferrocast_key_light']?.audio).toBeFalsy()

    const deessOpts = [
      opt({ key: 'threshold', kind: 'float', min: -48, max: 0, step: 0.5, slider: true }),
      opt({ key: 'amount', kind: 'float', min: 0, max: 18, step: 0.5, slider: true }),
      opt({ key: 'frequency', kind: 'int', min: 4000, max: 10000, step: 100, slider: true }),
    ]
    const deessHtml = renderToStaticMarkup(
      <RowLook.Provider value="inset">
        <FilterForm
          kind="ferrocast_deesser"
          source="Mic"
          opts={deessOpts}
          values={{ threshold: -24, amount: 6, frequency: 6500 }}
          onChange={vi.fn()}
        />
      </RowLook.Provider>,
    )
    expect(deessHtml).toContain('Threshold')
    expect(deessHtml).toContain('Strength')

    const keyOpts = [
      opt({ key: 'lift', kind: 'int', min: 0, max: 100, step: 1, slider: true }),
      opt({ key: 'warmth', kind: 'int', min: -50, max: 50, step: 1, slider: true }),
      opt({ key: 'dim_bg', kind: 'int', min: 0, max: 100, step: 1, slider: true }),
      opt({ key: 'softness', kind: 'int', min: 10, max: 100, step: 1, slider: true }),
      opt({ key: 'center_x', kind: 'int', min: 0, max: 100, step: 1, slider: true }),
      opt({ key: 'center_y', kind: 'int', min: 0, max: 100, step: 1, slider: true }),
    ]
    const keyHtml = renderToStaticMarkup(
      <RowLook.Provider value="inset">
        <FilterForm
          kind="ferrocast_key_light"
          source="Webcam"
          opts={keyOpts}
          values={{ lift: 35, warmth: 10, dim_bg: 25, softness: 60, center_x: 50, center_y: 42 }}
          onChange={vi.fn()}
        />
      </RowLook.Provider>,
    )
    expect(keyHtml).toContain('Face light')
    expect(keyHtml).toContain('Warmth')
    expect(keyHtml).toContain('Dim background')
  })
})
