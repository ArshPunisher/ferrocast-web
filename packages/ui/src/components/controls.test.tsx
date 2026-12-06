// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Button, IconButton, Switch } from './controls'
import { InfoLine, InfoTip } from './infotip'
import { Dialog, Sheet } from './overlays'
import { resetPreviewOverlayRegistry } from './preview-overlay-registry'

vi.mock('motion/react', async () => {
  const { createContext, createElement, Fragment } = await import('react')
  return {
    AnimatePresence: ({ children }: { children?: unknown }) =>
      createElement(Fragment, null, children as never),
    MotionConfigContext: createContext({ reducedMotion: 'user' }),
    useReducedMotion: () => false,
    motion: {
      div: ({
        children,
        className,
        tabIndex,
      }: {
        children?: unknown
        className?: string
        tabIndex?: number
      }) => createElement('div', { className, tabIndex }, children as never),
    },
  }
})

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement | null = null

async function render(node: ReactNode): Promise<HTMLDivElement> {
  host ??= document.body.appendChild(document.createElement('div'))
  root ??= createRoot(host)
  await act(async () => {
    root!.render(node)
  })
  return host
}

describe('idle icon classes in shared UI controls', () => {
  beforeEach(() => {
    resetPreviewOverlayRegistry()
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
    host?.remove()
    host = null
    document.body.innerHTML = ''
    resetPreviewOverlayRegistry()
    vi.restoreAllMocks()
  })

  it('IconButton uses the full-contrast icon token while idle and keeps Molten/danger/disabled states', async () => {
    const el = await render(
      <div>
        <IconButton label="Idle ghost">
          <svg aria-hidden="true" />
        </IconButton>
        <IconButton label="Idle outline" variant="outline">
          <svg aria-hidden="true" />
        </IconButton>
        <IconButton label="Molten primary" variant="primary">
          <svg aria-hidden="true" />
        </IconButton>
        <IconButton label="Molten secondary" variant="secondary">
          <svg aria-hidden="true" />
        </IconButton>
        <IconButton label="Danger fill" variant="danger">
          <svg aria-hidden="true" />
        </IconButton>
        <IconButton label="Disabled ghost" disabled>
          <svg aria-hidden="true" />
        </IconButton>
      </div>,
    )

    const ghost = el.querySelector<HTMLButtonElement>('button[aria-label="Idle ghost"]')!
    expect(ghost.className).toContain('text-icon')
    expect(ghost.className).not.toContain('text-text-2')
    expect(ghost.className).not.toContain('text-text-3')

    const outline = el.querySelector<HTMLButtonElement>('button[aria-label="Idle outline"]')!
    expect(outline.className).toContain('text-icon')

    const primary = el.querySelector<HTMLButtonElement>('button[aria-label="Molten primary"]')!
    expect(primary.className).toContain('text-on-btn-primary')
    expect(primary.className).not.toContain('text-icon')

    const secondary = el.querySelector<HTMLButtonElement>('button[aria-label="Molten secondary"]')!
    expect(secondary.className).toContain('text-molten-text')

    const danger = el.querySelector<HTMLButtonElement>('button[aria-label="Danger fill"]')!
    expect(danger.className).toContain('text-white')

    const disabled = el.querySelector<HTMLButtonElement>('button[aria-label="Disabled ghost"]')!
    expect(disabled.className).toContain('disabled:opacity-40')
  })

  it('Button ghost icon wrapper uses text-icon at rest while allowing active override', async () => {
    const el = await render(
      <div>
        <Button variant="ghost" icon={<svg data-testid="ghost-ic" aria-hidden="true" />}>
          Edit
        </Button>
        <Button
          variant="ghost"
          aria-pressed={true}
          icon={<svg data-testid="pressed-ic" aria-hidden="true" />}
        >
          Active
        </Button>
        <Button variant="primary" icon={<svg data-testid="primary-ic" aria-hidden="true" />}>
          Save
        </Button>
      </div>,
    )

    const ghostWrap = el.querySelector('[data-testid="ghost-ic"]')?.parentElement
    expect(ghostWrap?.className).toContain('text-icon')
    expect(ghostWrap?.className).toContain('[[aria-pressed=true]>&]:text-current')

    const primaryBtn = el.querySelector('[data-testid="primary-ic"]')?.closest('button')
    expect(primaryBtn?.className).toContain('text-on-btn-primary')
  })

  it('Dialog, Sheet, InfoTip and InfoLine idle buttons use text-icon instead of grey', async () => {
    await render(
      <div>
        <InfoTip label="More help">Tip body</InfoTip>
        <InfoLine detail="Line detail" label="More details">
          Summary
        </InfoLine>
        <Dialog open={true} onClose={() => {}} title="Dialog title">
          Body
        </Dialog>
        <Sheet open={true} onClose={() => {}} title="Sheet title">
          Body
        </Sheet>
      </div>,
    )

    const closeButtons = [
      ...document.body.querySelectorAll<HTMLButtonElement>('button[aria-label="Close"]'),
    ]
    expect(closeButtons.length).toBe(2)
    for (const btn of closeButtons) {
      expect(btn.className).toContain('text-icon')
      expect(btn.className).not.toContain('text-text-2')
      expect(btn.className).not.toContain('text-text-3')
    }

    const tipBtn = document.body.querySelector<HTMLButtonElement>('button[aria-label="More help"]')!
    expect(tipBtn.className).toContain('text-icon')
    expect(tipBtn.className).not.toContain('text-text-3')

    const lineBtn = document.body.querySelector<HTMLButtonElement>(
      'button[aria-label="More details"]',
    )!
    expect(lineBtn.className).toContain('text-icon')
    expect(lineBtn.className).not.toContain('text-text-3')
  })
})

describe('Switch with a mixed state', () => {
  afterEach(async () => {
    await act(async () => root?.unmount())
    root = null
    host?.remove()
    host = null
  })

  it('mixed is not a switch value (ARIA): it reads off, points at its hint, and a press turns it on', async () => {
    const seen: boolean[] = []
    const el = await render(
      <>
        <Switch
          checked="mixed"
          hideLabel
          label="Follow alerts"
          describedBy="hint"
          onChange={(v) => seen.push(v)}
        />
        <span id="hint">On for Twitch only</span>
      </>,
    )
    const sw = el.querySelector<HTMLButtonElement>('[role="switch"]')!
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(sw.getAttribute('data-mixed')).toBe('true')
    expect(sw.getAttribute('aria-describedby')).toBe('hint')
    await act(async () => sw.click())
    expect(seen).toEqual([true])
  })

  it('stays a plain on/off switch for a boolean', async () => {
    const seen: boolean[] = []
    const el = await render(
      <Switch checked hideLabel label="Follow alerts" onChange={(v) => seen.push(v)} />,
    )
    const sw = el.querySelector<HTMLButtonElement>('[role="switch"]')!
    expect(sw.getAttribute('aria-checked')).toBe('true')
    await act(async () => sw.click())
    expect(seen).toEqual([false])
  })
})
