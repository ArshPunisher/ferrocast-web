// The built-in sound picker: a select-only combobox whose popup opens a grouped listbox
// (No sound, Crystal, Felt, Classic). Arrow keys or a resting mouse play the sound under them;
// click or Enter picks it and closes; Escape, Tab or an outside click closes, stops the sound
// and changes nothing. Opening does not play anything by itself.

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { CaretDown, Check } from '@phosphor-icons/react'
import {
  SOUND_GROUPS,
  SOUND_LABEL,
  SOUND_USE,
  resolveSound,
  type BuiltinSound,
  type PlayableSound,
} from '@ferrocast/api'
import { PopoverSurface, cx } from '@ferrocast/ui'
import { playBuiltin, preloadBuiltins, stopBuiltin, unlockAudio } from '@ferrocast/overlays'

type Option = { id: PlayableSound | 'none'; group: string | null }
const OPTIONS: Option[] = [
  { id: 'none', group: null },
  ...SOUND_GROUPS.flatMap((g) => g.sounds.map((id) => ({ id, group: g.label }))),
]

export function SoundPicker({
  value,
  customName = null,
  volume,
  onChange,
  label = 'Built-in sound',
}: {
  /** The saved id; a retired one (Chime…) shows as the sound it plays now. */
  value: BuiltinSound | null
  /** Display name of the streamer's own sound file when one is set (value is null). */
  customName?: string | null | undefined
  volume: number
  onChange: (s: BuiltinSound) => void
  label?: string
}) {
  const base = useId()
  const listId = `${base}-list`
  const triggerRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const selected = value === null ? -1 : OPTIONS.findIndex((o) => o.id === resolveSound(value))
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(Math.max(0, selected))
  const [sounding, setSounding] = useState<string | null>(null)
  const hover = useRef<ReturnType<typeof setTimeout> | null>(null)
  const ring = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(
    () => () => {
      if (hover.current) clearTimeout(hover.current)
      if (ring.current) clearTimeout(ring.current)
      stopBuiltin()
    },
    [],
  )

  const ensureInView = (opt: HTMLElement | null) => {
    const box = listRef.current
    if (!opt || !box) return
    if (box.clientHeight > 0 && box.scrollHeight > box.clientHeight) {
      const br = box.getBoundingClientRect()
      const or = opt.getBoundingClientRect()
      if (or.top < br.top) box.scrollTop -= br.top - or.top + 4
      else if (or.bottom > br.bottom) box.scrollTop += or.bottom - br.bottom + 4
    } else {
      opt.scrollIntoView?.({ block: 'nearest' })
    }
  }

  useEffect(() => {
    if (!open) return
    preloadBuiltins(OPTIONS.map((o) => o.id))
    const idx = selected >= 0 ? selected : 0
    const raf = requestAnimationFrame(() => {
      ensureInView(document.getElementById(`${base}-${idx}`))
    })
    return () => cancelAnimationFrame(raf)
  }, [open, base, selected])

  const preview = (o: Option) => {
    if (o.id === 'none') {
      stopBuiltin()
      setSounding(null)
      return
    }
    const ms = playBuiltin(o.id, volume, true)
    setSounding(o.id)
    if (ring.current) clearTimeout(ring.current)
    ring.current = setTimeout(() => setSounding(null), ms)
  }

  const move = (i: number, sound = true) => {
    const n = Math.max(0, Math.min(OPTIONS.length - 1, i))
    setActive(n)
    ensureInView(document.getElementById(`${base}-${n}`))
    const o = OPTIONS[n]
    if (sound && o) preview(o)
  }

  const openList = () => {
    unlockAudio()
    setActive(Math.max(0, selected))
    setOpen(true)
  }

  const dismiss = () => {
    if (hover.current) clearTimeout(hover.current)
    if (ring.current) clearTimeout(ring.current)
    stopBuiltin()
    setSounding(null)
    setOpen(false)
  }

  const choose = (i: number) => {
    const o = OPTIONS[i]
    if (!o) return
    if (hover.current) clearTimeout(hover.current)
    setActive(i)
    onChange(o.id)
    setOpen(false)
    triggerRef.current?.focus({ preventScroll: true })
  }

  const onKey = (e: KeyboardEvent) => {
    if (!open) {
      if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault()
        openList()
      }
      return
    }
    unlockAudio()
    // The keys own the cursor now: a mouse rest that began earlier must not pull it back.
    if (hover.current) clearTimeout(hover.current)
    if (e.key === 'ArrowDown') move(active + 1)
    else if (e.key === 'ArrowUp') move(active - 1)
    else if (e.key === 'Home') move(0)
    else if (e.key === 'End') move(OPTIONS.length - 1)
    else if (e.key === 'Enter' || e.key === ' ') choose(active)
    else if (e.key === 'Escape') {
      e.stopPropagation()
      dismiss()
      triggerRef.current?.focus({ preventScroll: true })
    } else if (e.key === 'Tab') {
      dismiss()
      return
    } else return
    e.preventDefault()
  }

  const currentLabel =
    value === null ? customName?.trim() || 'Your sound' : SOUND_LABEL[resolveSound(value)]

  let lastGroup: string | null = null
  return (
    <div className="flex flex-col gap-1.5">
      <span id={`${base}-label`} className="text-[14.5px] font-semibold text-text">
        {label}
      </span>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        data-testid="sound-trigger"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-labelledby={`${base}-label ${base}-value`}
        aria-activedescendant={open ? `${base}-${active}` : undefined}
        onClick={() => (open ? dismiss() : openList())}
        onKeyDown={onKey}
        className="fc-press flex h-10 w-full items-center justify-between gap-2 rounded-control border border-line-strong bg-inset px-3 text-left text-[15px] font-medium text-text transition-[border-color,box-shadow] duration-150 hover:border-text-3 focus-visible:border-accent-text focus-visible:shadow-[0_0_0_3px_var(--fc-accent-soft)] focus-visible:outline-none"
      >
        <span id={`${base}-value`} className="min-w-0 flex-1 truncate" title={currentLabel}>
          {currentLabel}
        </span>
        <CaretDown
          size={15}
          aria-hidden="true"
          className={cx(
            'shrink-0 text-text-3 transition-transform duration-150',
            open && 'rotate-180',
          )}
        />
      </button>
      <PopoverSurface
        open={open}
        onClose={(reason) => {
          dismiss()
          if (reason === 'escape' || reason === 'tab') {
            triggerRef.current?.focus({ preventScroll: true })
          }
        }}
        anchorRef={triggerRef}
        surfaceRef={listRef}
        placement="bottom"
        align="start"
        matchAnchorWidth
        gap={6}
        edgePadding={8}
        closeOnTab
        id={listId}
        role="listbox"
        tabIndex={-1}
        aria-labelledby={`${base}-label`}
        aria-activedescendant={`${base}-${active}`}
        data-testid="sound-picker"
        onKeyDown={onKey}
        onPointerLeave={() => {
          if (hover.current) clearTimeout(hover.current)
        }}
        className="fc-scroll z-[80] max-h-[360px] overflow-y-auto overscroll-contain rounded-[12px] border border-line-strong bg-surface-2 py-1 shadow-pop focus-visible:outline-none"
      >
        {OPTIONS.map((o, i) => {
          const header = o.group !== lastGroup ? o.group : null
          lastGroup = o.group
          const isSel = i === selected
          return (
            <div key={o.id} role="presentation">
              {header && (
                <div
                  role="presentation"
                  className="px-3 pt-3 pb-1.5 font-mono text-[12.5px] font-semibold tracking-[0.04em] text-text-3 uppercase"
                >
                  {header}
                </div>
              )}
              <div
                id={`${base}-${i}`}
                role="option"
                aria-selected={isSel}
                onPointerEnter={(e) => {
                  if (e.pointerType !== 'mouse') return
                  if (hover.current) clearTimeout(hover.current)
                  // A short rest first, so sweeping across the list doesn't play every sound.
                  hover.current = setTimeout(() => move(i), 140)
                }}
                onClick={(e) => {
                  unlockAudio()
                  if (hover.current) clearTimeout(hover.current)
                  // Touch has no hover: a tap plays it too.
                  if ((e.nativeEvent as PointerEvent).pointerType !== 'mouse') preview(o)
                  choose(i)
                }}
                className={cx(
                  'mx-1 grid cursor-pointer grid-cols-[1fr_auto] items-center gap-2 rounded-[8px] px-2.5 py-2',
                  isSel && 'bg-accent-soft shadow-[inset_0_0_0_1px_var(--fc-accent-line)]',
                  !isSel && i === active && 'bg-surface-3',
                )}
              >
                <span className="min-w-0">
                  <span className="block text-[15px] font-medium text-text">
                    {SOUND_LABEL[o.id]}
                  </span>
                  {o.id !== 'none' && (
                    <small className="block text-[13.5px] text-text-3">{SOUND_USE[o.id]}</small>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className={cx(
                      'fc-eq flex h-3.5 items-end gap-[2px]',
                      sounding === o.id ? 'opacity-100' : 'opacity-0',
                    )}
                  >
                    <i />
                    <i />
                    <i />
                  </span>
                  {isSel && <Check size={15} className="text-accent-text" aria-hidden />}
                </span>
              </div>
            </div>
          )
        })}
      </PopoverSurface>
    </div>
  )
}
