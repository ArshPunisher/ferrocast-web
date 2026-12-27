// Floating bottom Look dock for Pro tip page colours and presets (API.md §9.2).
// Reuses the contrast rules and colour persistence from `@ferrocast/api` (`normaliseHex`,
// `fixTipColours`, `tipBrandApi`) and `savedColours` from `./Branding`.

import { useEffect, useId, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { ArrowCounterClockwise, Check, Lock, Warning, X } from '@phosphor-icons/react'
import {
  DEFAULT_TIP_COLOURS,
  describeError,
  fixTipColours,
  normaliseHex,
  tipBrandApi,
  type TipBrand,
  type TipColours,
} from '@ferrocast/api'
import {
  Button,
  IconButton,
  Input,
  PopoverSurface,
  Skeleton,
  cx,
  toast,
  useFlash,
  useToastAvoid,
} from '@ferrocast/ui'
import { LoadError } from '../Panel'
import { PRO_LINE } from '../pro/ProPanel'
import { useClient } from '../../lib/hooks'
import { href } from '../../lib/router'
import { savedColours } from './Branding'
import type { TipColourHighlight } from './TipPreview'

type ColourKey = keyof TipColours

const EASE = [0.22, 1, 0.36, 1] as const

const SWATCH_META: readonly { key: ColourKey; label: string }[] = [
  { key: 'background', label: 'Background' },
  { key: 'text', label: 'Text' },
  { key: 'accent', label: 'Accent' },
]

export const LOOK_PRESETS: readonly { name: string; colours: TipColours }[] = [
  { name: 'Light', colours: { background: '#f3f4f7', text: '#151821', accent: '#3461f5' } },
  { name: 'Night', colours: { background: '#0c0e12', text: '#eef0f4', accent: '#ff8a1f' } },
  { name: 'Violet', colours: { background: '#f4f1ff', text: '#1c1530', accent: '#6d3df2' } },
  { name: 'Forest', colours: { background: '#101a14', text: '#e8f3ec', accent: '#2fd27a' } },
]

function coloursEqual(a: TipColours, b: TipColours): boolean {
  return (
    normaliseHex(a.background) === normaliseHex(b.background) &&
    normaliseHex(a.text) === normaliseHex(b.text) &&
    normaliseHex(a.accent) === normaliseHex(b.accent)
  )
}

export function LookDock({
  brand,
  brandError,
  onRetry,
  draft,
  onDraft,
  onSaved,
  onHighlight,
  locked,
  closeSignal = 0,
}: {
  brand: TipBrand | null
  brandError: unknown
  onRetry: () => void
  draft: TipColours | null
  onDraft: (c: TipColours | null) => void
  onSaved: (b: TipBrand) => void
  onHighlight: (c: TipColourHighlight | null) => void
  locked: boolean
  /** Incremented by parent when another sheet opens so the swatch popover closes cleanly. */
  closeSignal?: number
}) {
  const client = useClient()
  const reduce = useReducedMotion()
  const hexId = useId()
  const editRevRef = useRef(0)
  const dockRef = useRef<HTMLDivElement>(null)
  const swatchRefs = useRef<Record<ColourKey, HTMLButtonElement | null>>({
    background: null,
    text: null,
    accent: null,
  })

  const saved = savedColours(brand)
  const current = draft ?? saved ?? DEFAULT_TIP_COLOURS
  const [raw, setRaw] = useState<Record<ColourKey, string>>(() => ({ ...current }))
  const [openKey, setOpenKey] = useState<ColourKey | null>(null)
  const [busy, setBusy] = useState<'save' | 'reset' | null>(null)
  const [savedFlash, flashSaved] = useFlash(1400)

  const dirty = draft !== null && !coloursEqual(draft, saved ?? DEFAULT_TIP_COLOURS)
  // "Saved" only while nothing newer is unsaved.
  const flash = savedFlash && !dirty
  const { changes } = fixTipColours(current)

  useToastAvoid(dockRef, true, [dirty, saved !== null, locked, brand !== null])

  // Keep text fields aligned when external brand data loads/resets or draft clears.
  useEffect(() => {
    if (draft !== null) return
    setRaw({
      background: current.background,
      text: current.text,
      accent: current.accent,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brand?.background, brand?.text, brand?.accent, draft === null])

  useEffect(() => {
    if (closeSignal > 0) setOpenKey(null)
  }, [closeSignal])

  if (locked) {
    return (
      <div
        ref={dockRef}
        id="tip-brand"
        className="sticky bottom-3 z-20 mx-auto mt-4 flex max-w-full flex-wrap items-center gap-x-3 gap-y-1 rounded-[22px] border border-line-strong bg-surface-1 px-4 py-2.5 shadow-pop max-md:static"
      >
        <span className="inline-flex items-center gap-1.5 text-[14px] font-bold text-text">
          <Lock size={15} className="shrink-0 text-icon" aria-hidden="true" />
          Look
        </span>
        <span className="text-[14px] text-text-2" data-testid="pro-line">
          {PRO_LINE}{' '}
          <a
            href={href({ name: 'settings', section: 'pro' })}
            className="inline-flex min-h-[44px] min-w-[44px] items-center font-semibold text-accent-text underline-offset-2 hover:underline sm:min-h-0 sm:min-w-0"
          >
            Pro
          </a>
        </span>
      </div>
    )
  }

  if (brandError) {
    return (
      <div ref={dockRef} id="tip-brand" className="mx-auto mt-4 w-full max-w-[540px]">
        <LoadError error={brandError} onRetry={onRetry} />
      </div>
    )
  }

  if (!brand) {
    return (
      <div ref={dockRef} id="tip-brand" className="mx-auto mt-4 flex justify-center">
        <Skeleton className="h-[58px] w-full max-w-[460px] rounded-[22px]" />
      </div>
    )
  }

  const closePopover = (restoreFocus = false) => {
    const key = openKey
    setOpenKey(null)
    if (key) {
      setRaw((prev) => ({ ...prev, [key]: current[key] }))
      if (restoreFocus) swatchRefs.current[key]?.focus()
    }
  }

  const pickPreset = (colours: TipColours) => {
    editRevRef.current += 1
    setRaw({ ...colours })
    if (coloursEqual(colours, saved ?? DEFAULT_TIP_COLOURS)) {
      onDraft(null)
    } else {
      onDraft(colours)
    }
  }

  const setColour = (key: ColourKey, value: string) => {
    editRevRef.current += 1
    setRaw((prev) => ({ ...prev, [key]: value }))
    const hex = normaliseHex(value)
    if (hex) {
      onDraft({ ...current, [key]: hex })
    }
  }

  const save = async () => {
    if (busy) return
    const rev = editRevRef.current
    setBusy('save')
    try {
      const b = await tipBrandApi(client).saveColours(current)
      onSaved(b)
      if (editRevRef.current === rev) {
        onDraft(null)
        setRaw({
          accent: b.accent ?? current.accent,
          background: b.background ?? current.background,
          text: b.text ?? current.text,
        })
        setOpenKey(null)
        flashSaved()
      }
      toast({
        tone: 'ok',
        message: 'Colours saved. Your tip page uses them now.',
        hint: b.changes.length ? b.changes.map((c) => c.message).join(' ') : null,
      })
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setBusy(null)
    }
  }

  const resetUnsaved = () => {
    editRevRef.current += 1
    const base = saved ?? DEFAULT_TIP_COLOURS
    onDraft(null)
    setRaw({ ...base })
    setOpenKey(null)
  }

  const resetToDefault = async () => {
    if (busy) return
    const rev = editRevRef.current
    setBusy('reset')
    try {
      await tipBrandApi(client).resetColours()
      // Read back, not patch: a picture saved meanwhile must not be undone on screen.
      onSaved(
        await tipBrandApi(client)
          .brand()
          .catch(() => ({ ...brand, accent: null, background: null, text: null, changes: [] })),
      )
      if (editRevRef.current === rev) {
        onDraft(null)
        setRaw({ ...DEFAULT_TIP_COLOURS })
        setOpenKey(null)
      }
      toast({ tone: 'ok', message: 'Back to the default colours.' })
    } catch (e) {
      const d = describeError(e)
      toast({ tone: 'error', message: d.message, hint: d.hint })
    } finally {
      setBusy(null)
    }
  }

  const activeMeta = openKey ? (SWATCH_META.find((s) => s.key === openKey) ?? null) : null
  const activeAnchor = openKey ? swatchRefs.current[openKey] : null
  const activeInvalid = openKey ? normaliseHex(raw[openKey]) === null : false

  return (
    <div
      ref={dockRef}
      id="tip-brand"
      role="region"
      aria-label="Page look"
      className="sticky bottom-3 z-20 mx-auto mt-4 flex max-w-full flex-wrap items-center gap-2 rounded-[22px] border border-line-strong bg-surface-1 px-2.5 py-1.5 shadow-pop max-md:static"
    >
      <span className="pl-1.5 text-[13.5px] font-bold text-text">Look</span>

      {/* Horizontal preset strip: full-width second row on phones so styles never squeeze */}
      <div
        role="group"
        aria-label="Page style"
        className="flex min-w-0 items-center gap-1.5 overflow-x-auto py-0.5 [scrollbar-width:none] max-sm:order-2 max-sm:basis-full"
      >
        {LOOK_PRESETS.map((preset) => {
          const active = coloursEqual(current, preset.colours)
          return (
            <button
              key={preset.name}
              type="button"
              aria-pressed={active}
              onClick={() => pickPreset(preset.colours)}
              className={cx(
                'fc-press inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[13px] border bg-surface-1 pr-2.5 pl-1.5 text-[13px] font-semibold whitespace-nowrap text-text transition-colors duration-150 select-none sm:min-h-9',
                'focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                active
                  ? 'border-[var(--fc-btn-primary)] bg-btn-soft'
                  : 'border-line hover:border-line-strong',
              )}
            >
              <span
                aria-hidden="true"
                className="grid size-6 shrink-0 place-items-center rounded-[7px] border border-black/15"
                style={{ background: preset.colours.background }}
              >
                <span
                  className="size-2.5 rounded-full"
                  style={{ background: preset.colours.accent }}
                />
              </span>
              {preset.name}
            </button>
          )
        })}
      </div>

      <span aria-hidden="true" className="hidden h-7 w-px shrink-0 bg-line sm:block" />

      {/* Three colour swatches: Background, Text, Accent */}
      <div
        role="group"
        aria-label="Custom colours"
        className="flex shrink-0 items-center gap-0.5 max-sm:ml-auto"
      >
        {SWATCH_META.map(({ key, label }) => {
          const isOpen = openKey === key
          return (
            <button
              key={key}
              ref={(el) => {
                swatchRefs.current[key] = el
              }}
              type="button"
              aria-label={label}
              title={label}
              aria-haspopup="dialog"
              aria-expanded={isOpen}
              onMouseEnter={() => onHighlight(key)}
              onMouseLeave={() => onHighlight(null)}
              onFocus={() => onHighlight(key)}
              onBlur={() => onHighlight(null)}
              onClick={() => {
                if (openKey === key) closePopover(false)
                else {
                  if (openKey) setRaw((prev) => ({ ...prev, [openKey]: current[openKey] }))
                  setOpenKey(key)
                }
              }}
              className={cx(
                'fc-press group relative grid size-11 shrink-0 place-items-center rounded-[12px] transition-colors duration-150',
                'hover:bg-surface-2 focus-visible:shadow-[var(--fc-focus-inset)] focus-visible:outline-none',
                isOpen && 'bg-btn-soft',
              )}
            >
              <span
                aria-hidden="true"
                className={cx(
                  'block size-6 rounded-full border-2 border-surface-1 transition-transform duration-150',
                  isOpen
                    ? 'ring-2 ring-[var(--fc-btn-primary)]'
                    : 'ring-1 ring-line-strong group-hover:scale-105',
                )}
                style={{ background: current[key] }}
              />
              {/* Visual tooltip label on hover/focus */}
              {!isOpen && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-8 left-1/2 hidden -translate-x-1/2 rounded-[7px] border border-line bg-surface-1 px-2 py-0.5 text-[12px] font-semibold whitespace-nowrap text-text shadow-1 group-hover:block group-focus-visible:block"
                >
                  {label}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {/* Save & Reset when colours are unsaved, or Reset to default when saved custom colours exist */}
      {(dirty || saved !== null || savedFlash) && (
        <div className="flex shrink-0 items-center gap-1.5 sm:pl-1 max-sm:order-3 max-sm:w-full max-sm:justify-end">
          {dirty ? (
            <Button
              variant="ghost"
              size="sm"
              className="min-h-[44px] sm:min-h-8"
              onClick={resetUnsaved}
            >
              Reset
            </Button>
          ) : (
            saved !== null && (
              <Button
                variant="ghost"
                size="sm"
                aria-label="Default colours"
                icon={<ArrowCounterClockwise size={15} aria-hidden="true" />}
                busy={busy === 'reset'}
                disabled={busy === 'save'}
                className="min-h-[44px] sm:min-h-8"
                onClick={() => void resetToDefault()}
              >
                Reset
              </Button>
            )
          )}
          {(dirty || savedFlash) && (
            <span className="relative inline-flex">
              {flash && !reduce && (
                <span
                  aria-hidden="true"
                  className="fc-tip-save-pulse pointer-events-none absolute -inset-[3px] rounded-control border-2 border-[var(--fc-btn-primary)]"
                />
              )}
              <Button
                variant="primary"
                size="sm"
                aria-label={flash ? 'Colours saved' : 'Save colours'}
                busy={busy === 'save'}
                disabled={!dirty || busy !== null}
                className="min-h-[44px] sm:min-h-8"
                icon={flash ? <Check size={15} weight="bold" aria-hidden="true" /> : undefined}
                onClick={() => void save()}
              >
                {flash ? 'Saved' : 'Save'}
              </Button>
            </span>
          )}
        </div>
      )}

      {/* Swatch colour popover growing from the clicked swatch */}
      {openKey && activeMeta && activeAnchor && (
        <PopoverSurface
          open={true}
          onClose={(reason) => {
            closePopover(reason === 'escape')
          }}
          anchorEl={activeAnchor}
          placement="top"
          align="center"
          gap={10}
          focusOnOpen="first"
          role="dialog"
          aria-label={`${activeMeta.label} colour`}
          className="w-[min(17.5rem,calc(100vw-24px))] rounded-panel border border-line-strong bg-surface-1 p-3 shadow-pop"
        >
          <motion.div
            initial={reduce ? false : { opacity: 0, scale: 0.92 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: reduce ? 0 : 0.16, ease: EASE }}
            style={{ transformOrigin: 'bottom center' }}
            className="flex flex-col gap-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={hexId} className="text-[14px] font-semibold text-text">
                {activeMeta.label}
              </label>
              <IconButton
                size="sm"
                label="Close colour picker"
                className="!size-11 sm:!size-8"
                onClick={() => closePopover(true)}
              >
                <X size={15} />
              </IconButton>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label={`${activeMeta.label} colour picker`}
                value={current[openKey]}
                onChange={(e) => setColour(openKey, e.target.value)}
                className="h-11 w-11 shrink-0 cursor-pointer rounded-control border border-line-strong bg-inset p-1 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
              />
              <Input
                id={hexId}
                value={raw[openKey]}
                spellCheck={false}
                autoCapitalize="none"
                maxLength={7}
                aria-invalid={activeInvalid || undefined}
                className="h-11 min-w-0 flex-1 font-mono uppercase"
                onChange={(e) => setColour(openKey, e.target.value)}
              />
            </div>

            {activeInvalid && (
              <p role="alert" className="m-0 text-[13.5px] font-semibold text-danger">
                Use a hex colour like #3461F5.
              </p>
            )}

            {changes.length > 0 && (
              <p
                role="status"
                data-testid="contrast-note"
                className="m-0 flex items-start gap-1.5 rounded-control border border-warn/40 bg-warn-soft px-2.5 py-2 text-[13px] leading-snug text-text"
              >
                <Warning size={15} className="mt-0.5 shrink-0 text-warn" aria-hidden="true" />
                <span>
                  {changes
                    .map(
                      (c) =>
                        `${c.field === 'text' ? 'Text' : 'Accent'} adjusts to ${c.to} (${c.contrast_after.toFixed(1)}:1) to stay readable.`,
                    )
                    .join(' ')}
                </span>
              </p>
            )}
          </motion.div>
        </PopoverSurface>
      )}
    </div>
  )
}
