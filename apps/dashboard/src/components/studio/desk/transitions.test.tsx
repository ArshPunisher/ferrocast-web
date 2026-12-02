import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { ApiError, type EngineScenes } from '@ferrocast/api'
import { DeskProvider, type Desk } from './common'
import {
  cellEffectiveInfo,
  gridStepCoord,
  parseNewDuration,
  sortMatrixRules,
  transitionSummary,
  TransitionsDialog,
} from './transitions'

let root: Root | null = null

function sampleScenes(): EngineScenes {
  return {
    scenes: [
      { name: 'Main', items: 2, current: true, preview: false, transition: null },
      {
        name: 'BRB',
        items: 1,
        current: false,
        preview: false,
        transition: { kind: 'cut_transition', ms: 0 },
        transition_name: 'Quick Cut',
      },
      { name: 'Outro', items: 1, current: false, preview: false, transition: null },
    ],
    current: 'Main',
    transition: { kind: 'fade_transition', ms: 300 },
    named_transitions: [
      { name: 'Smooth Fade', kind: 'fade_transition', ms: 300, settings: {}, default: true },
      { name: 'Quick Cut', kind: 'cut_transition', ms: 0, settings: {}, default: false },
      {
        name: 'Fast Swipe',
        kind: 'swipe_transition',
        ms: 450,
        settings: { direction: 'right' },
        default: false,
      },
    ],
    transition_matrix: [
      { from: null, to: 'BRB', transition: 'Quick Cut' },
      { from: 'Main', to: 'Outro', transition: 'Fast Swipe' },
    ],
  }
}

function makeDesk(
  overrides: Partial<Desk> = {},
  scenesData: EngineScenes | null = sampleScenes(),
): Desk {
  const api = {
    options: vi.fn().mockResolvedValue([]),
    defaults: vi.fn().mockResolvedValue({}),
    addNamedTransition: vi.fn().mockResolvedValue({
      name: 'Slide Up',
      kind: 'slide_transition',
      ms: 350,
      settings: {},
      default: false,
    }),
    updateNamedTransition: vi.fn().mockResolvedValue({
      name: 'Smooth Fade',
      kind: 'fade_transition',
      ms: 500,
      settings: {},
      default: true,
    }),
    renameNamedTransition: vi.fn().mockResolvedValue({
      name: 'Cinema Fade',
      kind: 'fade_transition',
      ms: 300,
      settings: {},
      default: true,
    }),
    duplicateNamedTransition: vi.fn().mockResolvedValue({
      name: 'Smooth Fade 2',
      kind: 'fade_transition',
      ms: 300,
      settings: {},
      default: false,
    }),
    setDefaultNamedTransition: vi.fn().mockResolvedValue(undefined),
    deleteNamedTransition: vi.fn().mockResolvedValue(undefined),
    setTransitionMatrixRule: vi.fn().mockResolvedValue(undefined),
  }
  return {
    api: api as unknown as Desk['api'],
    scenes: {
      data: scenesData,
      error: null,
      loading: scenesData === null,
      reload: vi.fn(),
      set: vi.fn(),
    } as unknown as Desk['scenes'],
    scene: 'Main',
    canvas: 'main',
    setCanvas: vi.fn(),
    size: { width: 1920, height: 1080 },
    pictureScenes: scenesData?.scenes ?? [],
    pictureCurrent: 'Main',
    allScenes: scenesData?.scenes ?? [],
    items: {
      data: [],
      error: null,
      loading: false,
      reload: vi.fn(),
      set: vi.fn(),
    } as unknown as Desk['items'],
    audio: {
      data: [],
      error: null,
      loading: false,
      reload: vi.fn(),
      set: vi.fn(),
    } as unknown as Desk['audio'],
    kinds: {
      data: { inputs: [], filters: [], transitions: [], encoders: [], outputs: [] },
      error: null,
      loading: false,
      reload: vi.fn(),
      set: vi.fn(),
    } as unknown as Desk['kinds'],
    prefs: {
      data: null,
      error: null,
      loading: false,
      reload: vi.fn(),
      set: vi.fn(),
    } as unknown as Desk['prefs'],
    refresh: vi.fn(),
    undone: 0,
    selected: null,
    select: vi.fn(),
    also: [],
    pickMore: vi.fn(),
    pickSet: vi.fn(),
    itemMenu: { current: null },
    editing: null,
    edit: vi.fn(),
    editTab: null,
    adding: null,
    setAdding: vi.fn(),
    stats: null,
    setStats: vi.fn(),
    clip: null,
    setClip: vi.fn(),
    filterClip: null,
    setFilterClip: vi.fn(),
    library: 0,
    bumpLibrary: vi.fn(),
    transforming: null,
    setTransforming: vi.fn(),
    transformClip: null,
    setTransformClip: vi.fn(),
    screens: {
      data: [],
      error: null,
      loading: false,
      reload: vi.fn(),
      set: vi.fn(),
    } as unknown as Desk['screens'],
    openSettings: vi.fn(),
    ...overrides,
  }
}

async function mountDialog(desk: Desk, tab: 'list' | 'matrix') {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  const host = document.body.appendChild(document.createElement('div'))
  root = createRoot(host)
  await act(async () => {
    root!.render(
      <DeskProvider value={desk}>
        <TransitionsDialog initial={{ tab }} onClose={vi.fn()} />
      </DeskProvider>,
    )
  })
  return host
}

function findButton(name: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (b) => b.getAttribute('aria-label') === name || b.textContent?.trim() === name,
  )
}

function findButtonMatching(re: RegExp): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
    re.test(b.getAttribute('aria-label') ?? b.textContent ?? ''),
  )
}

function setInputValue(el: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  set.call(el, value)
  el.dispatchEvent(new Event('input', { bubbles: true }))
}

function setSelectValue(el: HTMLSelectElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!
  set.call(el, value)
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

beforeEach(() => {
  ;(globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.matchMedia = ((q: string) => ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
    dispatchEvent: () => false,
    onchange: null,
  })) as typeof window.matchMedia
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.removeAttribute('open')
  }
})

afterEach(async () => {
  await act(async () => root?.unmount())
  root = null
  document.body.innerHTML = ''
})

describe('transition helpers and matrix grid math', () => {
  it('computes grid navigation skipping diagonal self cells', () => {
    expect(gridStepCoord(1, 0, 4, 4, 'ArrowRight')).toEqual([1, 2])
    expect(gridStepCoord(1, 2, 4, 4, 'ArrowLeft')).toEqual([1, 0])
    expect(gridStepCoord(0, 1, 4, 4, 'ArrowDown')).toEqual([2, 1])
    expect(gridStepCoord(2, 1, 4, 4, 'ArrowUp')).toEqual([0, 1])
    expect(gridStepCoord(3, 1, 4, 4, 'End')).toEqual([3, 2])
    expect(gridStepCoord(0, 0, 4, 4, 'ArrowUp')).toBeNull()
  })

  it('summarizes transitions and computes effective matrix cells with precedence', () => {
    expect(transitionSummary({ kind: 'cut_transition', ms: 0 })).toBe('Cut')
    expect(transitionSummary({ kind: 'fade_transition', ms: 300 })).toBe('Fade, 300 ms')

    const s = sampleScenes()
    expect(cellEffectiveInfo(s, 'Main', 'Outro')).toMatchObject({
      directRule: 'Fast Swipe',
      effectiveName: 'Fast Swipe',
      via: 'pair',
    })
    expect(cellEffectiveInfo(s, 'Outro', 'BRB')).toMatchObject({
      directRule: null,
      effectiveName: 'Quick Cut',
      via: 'to',
    })
    expect(cellEffectiveInfo(s, 'Outro', 'Main')).toMatchObject({
      directRule: null,
      effectiveName: 'Smooth Fade',
      via: 'default',
    })
  })

  it('sorts matrix rules deterministically: pairs -> Any to scene -> scene to Any', () => {
    const sorted = sortMatrixRules(
      [
        { from: 'Main', to: null, transition: 'A' },
        { from: null, to: 'BRB', transition: 'B' },
        { from: 'Main', to: 'Outro', transition: 'C' },
      ],
      ['Main', 'BRB', 'Outro'],
    )
    expect(sorted.map((r) => `${r.from ?? '*'}->${r.to ?? '*'}`)).toEqual([
      'Main->Outro',
      '*->BRB',
      'Main->*',
    ])
  })
})

describe('TransitionsDialog UI', () => {
  it('renders loading skeleton while scenes load', async () => {
    const desk = makeDesk({}, null)
    await mountDialog(desk, 'list')
    expect(document.querySelector('[data-testid="transitions-loading"]')).toBeTruthy()
  })

  it('renders empty matrix banner when no rules exist and handles grid keyboard nav', async () => {
    const emptyData: EngineScenes = { ...sampleScenes(), transition_matrix: [] }
    const desk = makeDesk({}, emptyData)
    await mountDialog(desk, 'matrix')
    expect(document.querySelector('[data-testid="matrix-empty-notice"]')).toBeTruthy()
    const cell = findButtonMatching(/From Any to Main:/i)!
    expect(cell).toBeTruthy()
    await act(async () => {
      cell.focus()
      cell.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    })
    expect(document.activeElement?.textContent).toContain('From Any to BRB:')
  })

  it('handles add, rename, duplicate, default, mobile rule creation, and error banner', async () => {
    const desk = makeDesk()
    const apiMock = desk.api as unknown as {
      addNamedTransition: ReturnType<typeof vi.fn>
      renameNamedTransition: ReturnType<typeof vi.fn>
      duplicateNamedTransition: ReturnType<typeof vi.fn>
      setDefaultNamedTransition: ReturnType<typeof vi.fn>
      setTransitionMatrixRule: ReturnType<typeof vi.fn>
    }
    apiMock.addNamedTransition.mockRejectedValueOnce(
      new ApiError(
        409,
        'studio_name_taken',
        'There is already a transition called "Smooth Fade".',
        'Pick another transition name.',
      ),
    )
    await mountDialog(desk, 'list')

    // Attempt duplicate name -> inline alert appears with plain error + hint.
    await act(async () => findButton('New transition')!.click())
    const nameInput = document.querySelector<HTMLInputElement>(
      'input[aria-label="New transition name"]',
    )!
    await act(async () => setInputValue(nameInput, 'Smooth Fade'))
    await act(async () => findButton('Add')!.click())
    const alert = document.querySelector('[role="alert"]')
    expect(alert).toBeTruthy()
    expect(alert!.textContent).toContain('Pick another transition name.')

    // Valid duplicate, rename, and default calls.
    await act(async () => findButton('Duplicate Smooth Fade')!.click())
    expect(apiMock.duplicateNamedTransition).toHaveBeenCalledWith('Smooth Fade')

    await act(async () => findButton('Rename Smooth Fade')!.click())
    const renameInput = document.querySelector<HTMLInputElement>(
      'input[aria-label="Rename Smooth Fade"]',
    )!
    await act(async () => setInputValue(renameInput, 'Cinema Fade'))
    await act(async () => findButton('Save')!.click())
    expect(apiMock.renameNamedTransition).toHaveBeenCalledWith('Smooth Fade', 'Cinema Fade')

    await act(async () => findButton('Set Quick Cut as default')!.click())
    expect(apiMock.setDefaultNamedTransition).toHaveBeenCalledWith('Quick Cut')

    // Switch to Matrix tab via Segmented radio control and submit a mobile matrix rule.
    const matrixRadio = [
      ...document.querySelectorAll<HTMLLabelElement>(
        '[role="radiogroup"][aria-label="Transitions view"] label',
      ),
    ]
      .find((l) => l.textContent === 'Transition matrix')!
      .querySelector<HTMLInputElement>('input')!
    await act(async () => matrixRadio.click())

    const fromSelect = document.querySelector<HTMLSelectElement>(
      'select[aria-label="Rule From scene"]',
    )!
    const toSelect = document.querySelector<HTMLSelectElement>(
      'select[aria-label="Rule To scene"]',
    )!
    await act(async () => {
      setSelectValue(fromSelect, 'BRB')
      setSelectValue(toSelect, 'Main')
    })
    await act(async () => findButton('Save matrix rule')!.click())
    expect(apiMock.setTransitionMatrixRule).toHaveBeenCalledWith({
      from: 'BRB',
      to: 'Main',
      transition: 'Smooth Fade',
    })
  })

  it('a scene named __any__ is its own scene, not the wildcard', async () => {
    const data = sampleScenes()
    data.scenes = [
      ...data.scenes,
      { name: '__any__', items: 1, current: false, preview: false, transition: null },
    ]
    const desk = makeDesk({}, data)
    const apiMock = desk.api as unknown as { setTransitionMatrixRule: ReturnType<typeof vi.fn> }
    await mountDialog(desk, 'matrix')
    const fromSelect = document.querySelector<HTMLSelectElement>(
      'select[aria-label="Rule From scene"]',
    )!
    const toSelect = document.querySelector<HTMLSelectElement>(
      'select[aria-label="Rule To scene"]',
    )!
    // The scene called __any__ as From, BRB as To: that exact pair, not "Any to BRB".
    const options = [...fromSelect.options].map((o) => o.text)
    expect(options.filter((t) => t === '__any__').length).toBe(1)
    const sceneOption = [...fromSelect.options].find((o) => o.text === '__any__')!
    await act(async () => {
      setSelectValue(fromSelect, sceneOption.value)
      setSelectValue(toSelect, 'BRB')
    })
    await act(async () => findButton('Save matrix rule')!.click())
    expect(apiMock.setTransitionMatrixRule).toHaveBeenCalledWith({
      from: '__any__',
      to: 'BRB',
      transition: 'Smooth Fade',
    })
  })

  it('an open cell editor stays on its pair when the scenes are reordered', async () => {
    const desk = makeDesk()
    const host = await mountDialog(desk, 'matrix')
    expect(host).toBeTruthy()
    // Open the editor for Main -> BRB.
    await act(async () => findButtonMatching(/From Main to BRB:/i)!.click())
    expect(
      document.querySelector('select[aria-label^="Select transition for Main to BRB"]'),
    ).toBeTruthy()
    // The scenes come in another order (BRB first): the editor is still Main -> BRB.
    const data = desk.scenes.data!
    const reordered: EngineScenes = {
      ...data,
      scenes: [data.scenes[1]!, data.scenes[0]!, data.scenes[2]!],
    }
    const desk2 = { ...desk, scenes: { ...desk.scenes, data: reordered } } as Desk
    await act(async () => {
      root!.render(
        <DeskProvider value={desk2}>
          <TransitionsDialog initial={{ tab: 'matrix' }} onClose={vi.fn()} />
        </DeskProvider>,
      )
    })
    const open = document.querySelector('select[aria-label^="Select transition for"]')
    expect(open?.getAttribute('aria-label')).toContain('Main to BRB')
  })

  it('clearing the duration field and leaving it keeps the saved length', async () => {
    const desk = makeDesk()
    const apiMock = desk.api as unknown as { updateNamedTransition: ReturnType<typeof vi.fn> }
    await mountDialog(desk, 'list')
    await act(async () => findButtonMatching(/Smooth Fade/)!.click())
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Duration for Smooth Fade"]',
    )!
    await act(async () => setInputValue(input, ''))
    await act(async () => input.dispatchEvent(new FocusEvent('focusout', { bubbles: true })))
    await act(async () => input.blur())
    expect(apiMock.updateNamedTransition).not.toHaveBeenCalled()
    expect(input.value).toBe('300')
    // A typed 0 is a real 0.
    await act(async () => setInputValue(input, '0'))
    await act(async () =>
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })),
    )
    expect(apiMock.updateNamedTransition).toHaveBeenCalledWith('Smooth Fade', { ms: 0 })
  })

  it('keeps the duration draft while typing when a poll refreshes the same transition object', async () => {
    const desk = makeDesk()
    await mountDialog(desk, 'list')
    await act(async () => findButtonMatching(/Smooth Fade/)!.click())
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Duration for Smooth Fade"]',
    )!
    await act(async () => setInputValue(input, '62'))
    expect(input.value).toBe('62')

    // A fresh scenes payload gives the same transition a new object reference: keep typing intact.
    const refreshed = sampleScenes()
    const desk2 = {
      ...desk,
      scenes: { ...desk.scenes, data: refreshed },
    } as Desk
    await act(async () => {
      root!.render(
        <DeskProvider value={desk2}>
          <TransitionsDialog initial={{ tab: 'list' }} onClose={vi.fn()} />
        </DeskProvider>,
      )
    })
    expect(
      document.querySelector<HTMLInputElement>('input[aria-label="Duration for Smooth Fade"]')!
        .value,
    ).toBe('62')

    // When the saved duration itself changes (e.g. another source updated it), sync the draft.
    const updated = sampleScenes()
    updated.named_transitions = updated.named_transitions!.map((t) =>
      t.name === 'Smooth Fade' ? { ...t, ms: 750 } : t,
    )
    const desk3 = {
      ...desk,
      scenes: { ...desk.scenes, data: updated },
    } as Desk
    await act(async () => {
      root!.render(
        <DeskProvider value={desk3}>
          <TransitionsDialog initial={{ tab: 'list' }} onClose={vi.fn()} />
        </DeskProvider>,
      )
    })
    expect(
      document.querySelector<HTMLInputElement>('input[aria-label="Duration for Smooth Fade"]')!
        .value,
    ).toBe('750')
  })

  it('does not say every switch uses the default while a scene has an older override', async () => {
    const data = sampleScenes()
    data.transition_matrix = []
    // BRB has its own (older) override, with no named rule behind it; the default is Smooth Fade.
    data.scenes = data.scenes.map((x) =>
      x.name === 'BRB' ? { ...x, transition_name: undefined } : x,
    ) as never
    const desk = makeDesk({}, data)
    await mountDialog(desk, 'matrix')
    const notice = document.querySelector('[data-testid="matrix-empty-notice"]')!.textContent ?? ''
    expect(notice).not.toMatch(/Every switch/i)
    expect(notice).toMatch(/BRB/)
  })

  it("does not call a named rule's projected transition an older override", async () => {
    const data = sampleScenes()
    data.transition_matrix = [] // the rule is gone; BRB still shows Quick Cut's projection by name
    const desk = makeDesk({}, data)
    await mountDialog(desk, 'matrix')
    const notice = document.querySelector('[data-testid="matrix-empty-notice"]')!.textContent ?? ''
    expect(notice).not.toMatch(/BRB/)
  })

  it('names the same default in the order note and the default cell for an older payload', async () => {
    const data = sampleScenes()
    delete (data as { named_transitions?: unknown }).named_transitions
    data.transition = { kind: 'cut_transition', ms: 0 }
    data.transition_matrix = []
    data.scenes = data.scenes.map((s) => ({ ...s, transition: null }))
    const desk = makeDesk({}, data)
    await mountDialog(desk, 'matrix')
    const text = document.body.textContent ?? ''
    expect(text).toContain('Default (Cut)')
    expect(text).not.toContain('Default (Fade)')
  })
})

describe('parseNewDuration', () => {
  it('keeps a real 0, rounds decimals, clamps, and falls back only for nothing or text', () => {
    expect(parseNewDuration('0')).toBe(0)
    expect(parseNewDuration('350.6')).toBe(351)
    expect(parseNewDuration('99999')).toBe(20000)
    expect(parseNewDuration('-5')).toBe(0)
    expect(parseNewDuration('')).toBe(300)
    expect(parseNewDuration('  ')).toBe(300)
    expect(parseNewDuration('abc')).toBe(300)
  })
})

describe('cellEffectiveInfo and the older per-scene override', () => {
  it('a scene whose projected transition comes from a named rule is not a legacy override', () => {
    const data = sampleScenes() // BRB: transition Cut and transition_name Quick Cut, with an Any -> BRB rule
    const info = cellEffectiveInfo(data, null, 'BRB')
    expect(info.directRule).toBe('Quick Cut')
    // Clearing the rule falls back to the default, not to the cut the rule itself projected.
    expect(info.inheritedName).toBe('Smooth Fade')
  })
})

describe('cellEffectiveInfo inherited name', () => {
  it("names what clearing the cell would play, not the cell's own rule", () => {
    const scenes = {
      scenes: [
        { name: 'Intro', items: 1, current: true, preview: false, transition: null },
        { name: 'Main', items: 1, current: false, preview: false, transition: null },
      ],
      current: 'Intro',
      transition: { kind: 'fade_transition', ms: 300 },
      named_transitions: [
        { name: 'Fade', kind: 'fade_transition', ms: 300, settings: {}, default: true },
        { name: 'Stinger', kind: 'obs_stinger_transition', ms: 0, settings: {}, default: false },
        { name: 'Swipe', kind: 'swipe_transition', ms: 400, settings: {}, default: false },
      ],
      transition_matrix: [
        { from: 'Intro', to: 'Main', transition: 'Stinger' },
        { from: null, to: 'Main', transition: 'Swipe' },
      ],
    } as unknown as EngineScenes
    const info = cellEffectiveInfo(scenes, 'Intro', 'Main')
    expect(info.directRule).toBe('Stinger')
    expect(info.effectiveName).toBe('Stinger')
    expect(info.inheritedName).toBe('Swipe')
  })
})
