import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  computeToastAvoidOffset,
  currentToasts,
  dismissToast,
  dismissToastByKey,
  safeToastHref,
  toast,
} from './overlays'

describe('toasts', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    for (const t of currentToasts()) dismissToast(t.id)
    vi.useRealTimers()
  })

  it('a toast with the same key replaces the old one in place', () => {
    toast({ tone: 'info', message: 'Saved.' })
    toast({ tone: 'warn', message: 'Panic mode is on.', key: 'panic' })
    toast({ tone: 'info', message: 'Copied.' })
    toast({ tone: 'ok', message: 'Panic mode is off.', key: 'panic' })
    expect(currentToasts().map((t) => t.message)).toEqual([
      'Saved.',
      'Panic mode is off.',
      'Copied.',
    ])
  })

  it('on, off, on: only the latest state is shown', () => {
    for (const on of [true, false, true, false, true])
      toast({ tone: on ? 'warn' : 'ok', message: on ? 'On.' : 'Off.', key: 'panic' })
    expect(currentToasts()).toHaveLength(1)
    expect(currentToasts()[0]?.message).toBe('On.')
  })

  it('the replaced toast’s timer never dismisses the new one early', () => {
    toast({ tone: 'warn', message: 'First.', key: 'obs', duration: 1000 })
    vi.advanceTimersByTime(900)
    toast({ tone: 'ok', message: 'Second.', key: 'obs', duration: 1000 })
    vi.advanceTimersByTime(500)
    expect(currentToasts().map((t) => t.message)).toEqual(['Second.'])
    vi.advanceTimersByTime(600)
    expect(currentToasts()).toHaveLength(0)
  })

  it('an identical toast never stacks a copy', () => {
    toast({ tone: 'ok', message: 'Saved.' })
    toast({ tone: 'ok', message: 'Saved.' })
    toast({ tone: 'error', message: 'Saved.' })
    expect(currentToasts().map((t) => t.tone)).toEqual(['ok', 'error'])
  })

  it('different toasts still stack, at most four', () => {
    for (let i = 0; i < 6; i++) toast({ tone: 'info', message: `n${i}` })
    expect(currentToasts().map((t) => t.message)).toEqual(['n2', 'n3', 'n4', 'n5'])
  })

  it('retains onDismiss callback without firing on programmatic dismissToast', () => {
    const onDismiss = vi.fn()
    const id = toast({ tone: 'warn', message: 'Mic sounds quiet.', onDismiss })
    expect(currentToasts()[0]?.onDismiss).toBe(onDismiss)
    dismissToast(id)
    expect(onDismiss).not.toHaveBeenCalled()
  })

  it('keeps persistent (duration: null) toasts open until cleared or replaced by an auto-closing toast', () => {
    toast({ tone: 'warn', key: 'obs', message: 'OBS disconnected.', duration: null })
    vi.advanceTimersByTime(60_000)
    expect(currentToasts().map((t) => t.message)).toEqual(['OBS disconnected.'])

    toast({ tone: 'info', key: 'obs', message: 'OBS reconnected.' })
    expect(currentToasts().map((t) => t.message)).toEqual(['OBS reconnected.'])
    vi.advanceTimersByTime(3900)
    expect(currentToasts()).toHaveLength(0)
  })

  it('cancels an auto-close timer when replaced by a persistent toast on the same key', () => {
    toast({ tone: 'info', key: 'mic-link', message: 'Your mic is back.' })
    vi.advanceTimersByTime(2000)
    toast({ tone: 'error', key: 'mic-link', message: 'Mic failed.', duration: null })
    vi.advanceTimersByTime(10_000)
    expect(currentToasts().map((t) => t.message)).toEqual(['Mic failed.'])
  })

  it('dismissToastByKey closes only the matching keyed toast', () => {
    toast({ tone: 'warn', key: 'obs', message: 'OBS down.', duration: null })
    toast({ tone: 'warn', key: 'mic', message: 'Mic down.', duration: null })
    dismissToastByKey('obs')
    expect(currentToasts().map((t) => t.key)).toEqual(['mic'])
  })

  it('safeToastHref keeps safe internal/https URLs and blocks unsafe schemes', () => {
    expect(safeToastHref('/settings#audio')).toBe('/settings#audio')
    expect(safeToastHref('#/studio')).toBe('#/studio')
    expect(safeToastHref('?tab=1')).toBe('?tab=1')
    expect(safeToastHref('https://ferrocast.app/help')).toBe('https://ferrocast.app/help')
    expect(safeToastHref('javascript:alert(1)')).toBeNull()
    expect(safeToastHref('data:text/html,hi')).toBeNull()
    expect(safeToastHref('//evil.example.com')).toBeNull()
    expect(safeToastHref('   ')).toBeNull()
  })

  it('computeToastAvoidOffset clears overlapping bottom-right obstacles without reacting to left/top panels', () => {
    // Chat box docked on the left column does not overlap a bottom-right stack.
    expect(
      computeToastAvoidOffset({
        stackLeft: 880,
        stackRight: 1264,
        stackHeight: 60,
        baselineBottom: 756,
        minTop: 64,
        obstacles: [{ top: 700, right: 360, bottom: 760, left: 12 }],
      }),
    ).toBe(0)

    // Chat box at the top of the right column above the stack leaves bottom offset at 0.
    expect(
      computeToastAvoidOffset({
        stackLeft: 880,
        stackRight: 1264,
        stackHeight: 60,
        baselineBottom: 756,
        minTop: 64,
        obstacles: [{ top: 120, right: 1268, bottom: 200, left: 940 }],
      }),
    ).toBe(0)

    // Chat composer at the bottom of the right column lifts the stack 12 px clear above its top.
    expect(
      computeToastAvoidOffset({
        stackLeft: 880,
        stackRight: 1264,
        stackHeight: 60,
        baselineBottom: 756,
        minTop: 64,
        obstacles: [{ top: 704, right: 1268, bottom: 760, left: 940 }],
      }),
    ).toBe(64)

    // Stacked obstacles (dock footer + floating pill above it) resolve independently of array order.
    const stackedA = computeToastAvoidOffset({
      stackLeft: 880,
      stackRight: 1264,
      stackHeight: 56,
      baselineBottom: 756,
      minTop: 64,
      obstacles: [
        { top: 724, right: 1268, bottom: 756, left: 940 },
        { top: 660, right: 1260, bottom: 700, left: 1120 },
      ],
    })
    const stackedB = computeToastAvoidOffset({
      stackLeft: 880,
      stackRight: 1264,
      stackHeight: 56,
      baselineBottom: 756,
      minTop: 64,
      obstacles: [
        { top: 660, right: 1260, bottom: 700, left: 1120 },
        { top: 724, right: 1268, bottom: 756, left: 940 },
      ],
    })
    expect(stackedA).toBe(108)
    expect(stackedB).toBe(108)

    // Clamps lift at minTop and ignores degenerate rects.
    expect(
      computeToastAvoidOffset({
        stackLeft: 880,
        stackRight: 1264,
        stackHeight: 100,
        baselineBottom: 400,
        minTop: 80,
        obstacles: [
          { top: 40, right: 1264, bottom: 420, left: 900 },
          { top: Number.NaN, right: 1264, bottom: 420, left: 900 },
          { top: 300, right: 900, bottom: 350, left: 900 },
        ],
      }),
    ).toBe(220)
  })
})
