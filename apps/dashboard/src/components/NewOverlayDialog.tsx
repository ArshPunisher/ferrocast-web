import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import {
  ArrowsOutCardinal,
  Copy,
  MonitorPlay,
  PaintBrush,
  SquaresFour,
} from '@phosphor-icons/react'
import {
  ApiError,
  OVERLAY_MAX_H,
  OVERLAY_MAX_W,
  OVERLAY_MIN_H,
  OVERLAY_MIN_W,
  OVERLAY_SIZES,
  OVERLAY_SIZE_MESSAGE,
  checkOverlaySize,
  describeError,
  type Overlay,
  type OverlayPreset,
} from '@ferrocast/api'
import { Button, Dialog, Field, Input, Select, cx, toast } from '@ferrocast/ui'
import { useClient } from '../lib/hooks'
import { go } from '../lib/router'
import { useLive } from '../lib/store'
import { useEngine } from './studio/desk/common'

type SizeKey = (typeof OVERLAY_SIZES)[number]['key'] | 'studio' | 'custom'
type Mode = 'blank' | 'theme' | 'copy'

const BLANK_STARTS: { value: OverlayPreset; label: string }[] = [
  { value: 'blank', label: 'Empty board' },
  { value: 'alerts_only', label: 'Just alerts' },
  { value: 'chat_only', label: 'Just chat' },
  { value: 'starter', label: 'Everything' },
]

/** Whole pixels only: "1280", never "12.5" or "1e3". */
const parsePx = (v: string): number | null => (/^\d{1,5}$/.test(v.trim()) ? Number(v) : null)

/** A little picture of the canvas's shape: the longest side is 32 px. */
function Shape({ width, height }: { width: number; height: number }) {
  const k = 32 / Math.max(width, height)
  return (
    <span className="flex h-9 w-full items-center justify-center" aria-hidden="true">
      <span
        className="block rounded-[3px] border-[1.5px] border-current"
        style={{
          width: Math.max(8, Math.round(width * k)),
          height: Math.max(8, Math.round(height * k)),
        }}
      />
    </span>
  )
}

/** One choice of a radio group, drawn as a card. The input is the real control. */
function Choice({
  name,
  value,
  checked,
  disabled,
  onChange,
  icon,
  title,
  sub,
}: {
  name: string
  value: string
  checked: boolean
  disabled?: boolean
  onChange: () => void
  icon: ReactNode
  title: string
  sub: string
}) {
  return (
    <label
      className={cx(
        'flex min-w-0 flex-col items-center gap-0.5 rounded-[12px] border px-2 py-2.5 text-center text-text transition-colors has-[:focus-visible]:shadow-[var(--fc-focus)]',
        disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
        checked ? 'fc-picked border-transparent' : 'border-line hover:border-line-strong',
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={onChange}
        className="sr-only"
      />
      <span className="flex h-9 items-center justify-center">{icon}</span>
      <b className="text-sm leading-tight font-semibold">{title}</b>
      <span className="text-[12px] leading-tight text-text-2">{sub}</span>
    </label>
  )
}

/**
 * New overlay, size first (design Stage S6): pick a canvas size, then start blank, from a
 * theme or as a copy of one you have (scaled to the new size by the engine).
 */
export function NewOverlayDialog({
  open,
  onClose,
  overlays,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  /** The overlays that exist, for "Copy one". */
  overlays: Overlay[]
  onCreated: (o: Overlay) => void
}) {
  const client = useClient()
  const engine = useEngine()
  // The headless server has no Studio: its canvas is not asked for (the answer is always a 422).
  const headless = useLive((s) => s.status?.headless === true)
  const uid = useId()
  const [name, setName] = useState('')
  const [size, setSize] = useState<SizeKey>('1080p')
  const [customW, setCustomW] = useState('1920')
  const [customH, setCustomH] = useState('1080')
  const [mode, setMode] = useState<Mode>('blank')
  const [start, setStart] = useState<OverlayPreset>('blank')
  const [copyId, setCopyId] = useState('')
  const [nameError, setNameError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // The Studio's saved canvas (it is known whether or not the Studio runs). Null until it
  // answers, and when this app has no Studio: its card is then left out.
  const [studio, setStudio] = useState<{ width: number; height: number } | null>(null)

  useEffect(() => {
    if (!open) return
    setName('')
    setSize('1080p')
    setCustomW('1920')
    setCustomH('1080')
    setMode('blank')
    setStart('blank')
    setCopyId('')
    setNameError(null)
    setFormError(null)
    setBusy(false)
    // Whatever the last opening learned is stale: the card stays out until this lookup
    // answers with a size the engine accepts, so a quick click never sends an old size.
    setStudio(null)
    if (headless) return
    let live = true
    void engine
      .studioSettings()
      .then((s) => {
        if (!live) return
        setStudio(
          checkOverlaySize(s.width, s.height) === null
            ? { width: s.width, height: s.height }
            : null,
        )
      })
      .catch(() => {
        if (live) setStudio(null)
      })
    return () => {
      live = false
    }
  }, [open, engine, headless])

  // The studio card can disappear while it is picked (a late answer never picks it for you).
  const effectiveSize: SizeKey = size === 'studio' && !studio ? '1080p' : size

  const customPx = useMemo(() => ({ w: parsePx(customW), h: parsePx(customH) }), [customW, customH])
  const customError = useMemo(() => {
    if (effectiveSize !== 'custom') return null
    if (!customW.trim() || !customH.trim()) return 'Type a width and a height.'
    if (customPx.w === null || customPx.h === null) return 'Use whole numbers, like 1920 and 1080.'
    return checkOverlaySize(customPx.w, customPx.h)
  }, [effectiveSize, customW, customH, customPx])

  const resolved = useMemo((): { width: number; height: number } | null => {
    if (effectiveSize === 'custom')
      return customError || customPx.w === null || customPx.h === null
        ? null
        : { width: customPx.w, height: customPx.h }
    if (effectiveSize === 'studio') return studio
    return OVERLAY_SIZES.find((s) => s.key === effectiveSize) ?? null
  }, [effectiveSize, customError, customPx, studio])

  const copyable = overlays.length > 0
  const chosenCopy = overlays.find((o) => o.id === copyId) ?? overlays[0]

  const create = async () => {
    if (busy) return
    if (mode === 'theme') {
      onClose()
      // A portrait canvas opens the gallery on its Vertical filter.
      const vertical = resolved !== null && resolved.height > resolved.width
      go(
        vertical
          ? { name: 'store', kind: 'theme', orientation: 'vertical' }
          : { name: 'store', kind: 'theme' },
      )
      return
    }
    const n = name.trim()
    if (!n) {
      setNameError('Give it a name, like “Starting soon”.')
      return
    }
    if (!resolved) {
      // A custom size says what is wrong right under its fields.
      if (!customError) setFormError(OVERLAY_SIZE_MESSAGE)
      return
    }
    setNameError(null)
    setFormError(null)
    setBusy(true)
    try {
      const o = await client.createOverlay(n, mode === 'blank' ? start : undefined, {
        width: resolved.width,
        height: resolved.height,
        ...(mode === 'copy' && chosenCopy ? { copyFromId: chosenCopy.id } : {}),
      })
      toast({ tone: 'ok', message: `“${o.name}” is ready.` })
      onCreated(o)
    } catch (e) {
      const d = describeError(e)
      const message = d.message.replace(/^\w+: /, '')
      // A name that is taken or empty belongs under the name; the rest is about the size or
      // the overlay to copy.
      if (e instanceof ApiError && (e.status === 409 || /^name\b/i.test(d.message)))
        setNameError(message)
      else setFormError(d.hint ? `${message} ${d.hint}` : message)
    } finally {
      setBusy(false)
    }
  }

  const sizeName = `${uid}-size`
  const modeName = `${uid}-mode`
  const subtitle = studio
    ? `Pick its size. Your Studio is ${studio.width} × ${studio.height}.`
    : 'Pick its size.'

  return (
    <Dialog
      open={open}
      onClose={() => {
        if (!busy) onClose()
      }}
      title="New overlay"
      description={subtitle}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" busy={busy} onClick={() => void create()}>
            {mode === 'theme' ? 'Choose a theme' : 'Create'}
          </Button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        {mode !== 'theme' && (
          <Field label="Name" error={nameError}>
            {(p) => (
              <Input
                {...p}
                autoFocus
                data-autofocus
                value={name}
                maxLength={60}
                placeholder="Starting soon…"
                onChange={(e) => {
                  setName(e.target.value)
                  setNameError(null)
                }}
              />
            )}
          </Field>
        )}

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[14.5px] font-semibold text-text">Size</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {OVERLAY_SIZES.map((s) => (
              <Choice
                key={s.key}
                name={sizeName}
                value={s.key}
                checked={effectiveSize === s.key}
                onChange={() => setSize(s.key)}
                icon={<Shape width={s.width} height={s.height} />}
                title={s.label}
                sub={`${s.width} × ${s.height}`}
              />
            ))}
            {studio && (
              <Choice
                name={sizeName}
                value="studio"
                checked={effectiveSize === 'studio'}
                onChange={() => setSize('studio')}
                icon={<MonitorPlay size={26} />}
                title="Match my Studio"
                sub={`${studio.width} × ${studio.height}`}
              />
            )}
            <Choice
              name={sizeName}
              value="custom"
              checked={effectiveSize === 'custom'}
              onChange={() => setSize('custom')}
              icon={<ArrowsOutCardinal size={26} />}
              title="Custom"
              sub="width × height"
            />
          </div>
          {effectiveSize === 'custom' && (
            <div className="mt-1 flex flex-col gap-2">
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label="Width"
                  hint={`${OVERLAY_MIN_W} to ${OVERLAY_MAX_W} pixels`}
                  hintVisible
                >
                  {(p) => (
                    <Input
                      {...p}
                      inputMode="numeric"
                      autoComplete="off"
                      value={customW}
                      onChange={(e) => {
                        setCustomW(e.target.value)
                        setFormError(null)
                      }}
                      aria-invalid={customError ? true : undefined}
                    />
                  )}
                </Field>
                <Field
                  label="Height"
                  hint={`${OVERLAY_MIN_H} to ${OVERLAY_MAX_H} pixels`}
                  hintVisible
                >
                  {(p) => (
                    <Input
                      {...p}
                      inputMode="numeric"
                      autoComplete="off"
                      value={customH}
                      onChange={(e) => {
                        setCustomH(e.target.value)
                        setFormError(null)
                      }}
                      aria-invalid={customError ? true : undefined}
                    />
                  )}
                </Field>
              </div>
              {customError && (
                <p role="alert" className="text-[14px] leading-snug font-semibold text-danger">
                  {customError}
                </p>
              )}
            </div>
          )}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-[14.5px] font-semibold text-text">Start with</legend>
          <div className="grid grid-cols-3 gap-2">
            <Choice
              name={modeName}
              value="blank"
              checked={mode === 'blank'}
              onChange={() => setMode('blank')}
              icon={<SquaresFour size={26} />}
              title="Blank"
              sub="empty board"
            />
            <Choice
              name={modeName}
              value="theme"
              checked={mode === 'theme'}
              onChange={() => setMode('theme')}
              icon={<PaintBrush size={26} />}
              title="From a theme"
              sub="browse themes"
            />
            <Choice
              name={modeName}
              value="copy"
              checked={mode === 'copy'}
              disabled={!copyable}
              onChange={() => setMode('copy')}
              icon={<Copy size={26} />}
              title="Copy one"
              sub={copyable ? 'of my overlays' : 'none yet'}
            />
          </div>
          {mode === 'blank' && (
            <Field label="Widgets">
              {(p) => (
                <Select
                  {...p}
                  value={start}
                  onChange={(e) => setStart(e.target.value as OverlayPreset)}
                >
                  {BLANK_STARTS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {mode === 'copy' && copyable && (
            <Field
              label="Overlay to copy"
              hint="Its widgets are moved and resized to fit the new size. The original stays as it is."
              hintVisible
            >
              {(p) => (
                <Select
                  {...p}
                  value={chosenCopy?.id ?? ''}
                  onChange={(e) => setCopyId(e.target.value)}
                >
                  {overlays.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.width} × {o.height})
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
          {mode === 'theme' && (
            <p className="text-[14px] leading-snug text-text-2">
              Themes open in the Store and come in their own size for now.
            </p>
          )}
        </fieldset>

        {formError && (
          <p role="alert" className="text-[14px] leading-snug font-semibold text-danger">
            {formError}
          </p>
        )}
      </form>
    </Dialog>
  )
}
