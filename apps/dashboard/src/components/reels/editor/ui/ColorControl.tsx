import { useEffect, useId, useRef, useState } from 'react'
import { ArrowCounterClockwise, Eyedropper } from '@phosphor-icons/react'
import type { Hex } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { useEditor } from '../context'
import { DEFAULT_SWATCHES, loadRecentColors, pushRecentColor } from '../layout-prefs'

declare global {
  interface Window {
    EyeDropper?: new () => { open(): Promise<{ sRGBHex: string }> }
  }
}

export interface ColorControlProps {
  id?: string
  label: string
  value: Hex
  defaultValue?: Hex
  disabled?: boolean
  onChange: (hex: Hex) => void
}

const activeListeners = new Set<(openId: string) => void>()
function notifyColorOpen(id: string) {
  for (const fn of activeListeners) fn(id)
}

/**
 * Compact 2-column color control with hex entry, swatches, recent colors, native
 * fine picker, and EyeDropper screen sampler where supported. Expands inline so
 * mobile sheets never stack a popup on top of another popup.
 */
export function ColorControl({
  id,
  label,
  value,
  defaultValue,
  disabled = false,
  onChange,
}: ColorControlProps) {
  const autoId = useId()
  const controlId = id ?? autoId
  const [open, setOpen] = useState(false)
  const [hexDraft, setHexDraft] = useState(value)
  const [recents, setRecents] = useState<string[]>(() => loadRecentColors())

  useEffect(() => {
    setHexDraft(value)
  }, [value])

  useEffect(() => {
    const listener = (openedId: string) => {
      if (openedId !== controlId) setOpen(false)
    }
    activeListeners.add(listener)
    return () => {
      activeListeners.delete(listener)
    }
  }, [controlId])

  // The colour wheel reports every step of a drag: one undo step and one recent colour for all of them.
  const { store } = useEditor()
  const wheelRef = useRef<{ hex: Hex; timer: number } | null>(null)
  const settleWheel = () => {
    const wheel = wheelRef.current
    if (!wheel) return
    clearTimeout(wheel.timer)
    wheelRef.current = null
    store.getState().endDrag()
    setRecents(pushRecentColor(wheel.hex))
  }
  const settleRef = useRef(settleWheel)
  useEffect(() => {
    settleRef.current = settleWheel
  })
  useEffect(() => {
    // The next press anywhere ends the wheel's step first, so it never closes another drag's.
    const settle = () => settleRef.current()
    window.addEventListener('pointerdown', settle, true)
    return () => {
      window.removeEventListener('pointerdown', settle, true)
      settle()
    }
  }, [])
  const onWheelPick = (hex: Hex) => {
    if (wheelRef.current) clearTimeout(wheelRef.current.timer)
    else store.getState().beginDrag(label)
    wheelRef.current = { hex, timer: window.setTimeout(() => settleRef.current(), 500) }
    onChange(hex)
  }

  const hasEyeDropper = typeof window !== 'undefined' && typeof window.EyeDropper === 'function'
  const isDirty = defaultValue !== undefined && value.toLowerCase() !== defaultValue.toLowerCase()

  const applyHex = (raw: string) => {
    const norm = raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`
    if (!/^#[0-9a-fA-F]{6}$/.test(norm)) return false
    const lower = norm.toLowerCase()
    setRecents(pushRecentColor(lower))
    onChange(lower)
    return true
  }

  const handleEyeDropper = async () => {
    if (!window.EyeDropper) return
    try {
      const picker = new window.EyeDropper()
      const res = await picker.open()
      if (res?.sRGBHex) applyHex(res.sRGBHex)
    } catch {
      // User canceled eyedropper cleanly.
    }
  }

  return (
    <div className="re-col-wrap">
      <div className="re-ins-row">
        <span className="re-scrub-label">{label}</span>
        <div className="re-col-ctrl">
          <button
            type="button"
            id={id}
            className="re-col-trigger"
            aria-label={label}
            aria-expanded={open}
            disabled={disabled}
            onClick={() => {
              setOpen((cur) => {
                const next = !cur
                if (next) {
                  notifyColorOpen(controlId)
                  setRecents(loadRecentColors())
                }
                return next
              })
            }}
          >
            <span className="re-col-dot" style={{ background: value }} aria-hidden="true" />
            <span className="re-col-hex">{value.toUpperCase()}</span>
          </button>
          {isDirty && (
            <button
              type="button"
              className="re-mini-reset"
              aria-label={`Reset ${label}`}
              title={`Reset ${label}`}
              disabled={disabled}
              onClick={() => onChange(defaultValue!)}
            >
              <ArrowCounterClockwise size={12} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="re-col-tray" role="group" aria-label={`${label} palette`}>
          <div className="re-col-swatches">
            {DEFAULT_SWATCHES.map((swatch) => (
              <button
                key={swatch}
                type="button"
                className={cx(
                  're-col-swatch',
                  swatch.toLowerCase() === value.toLowerCase() && 're-col-swatch-on',
                )}
                aria-label={`Pick ${swatch}`}
                style={{ background: swatch }}
                onClick={() => applyHex(swatch)}
              />
            ))}
          </div>

          {recents.length > 0 && (
            <div className="re-col-recents">
              <span className="re-col-sublabel">Recent</span>
              <div className="re-col-swatches">
                {recents.slice(0, 8).map((swatch) => (
                  <button
                    key={`rec-${swatch}`}
                    type="button"
                    className={cx(
                      're-col-swatch',
                      swatch.toLowerCase() === value.toLowerCase() && 're-col-swatch-on',
                    )}
                    aria-label={`Recent ${swatch}`}
                    style={{ background: swatch }}
                    onClick={() => applyHex(swatch)}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="re-col-bar">
            <input
              type="text"
              className="re-col-text"
              aria-label={`${label} hex`}
              value={hexDraft}
              maxLength={7}
              onChange={(e) => {
                const v = e.target.value
                setHexDraft(v)
                const norm = v.trim().startsWith('#') ? v.trim() : `#${v.trim()}`
                if (/^#[0-9a-fA-F]{6}$/.test(norm)) onChange(norm.toLowerCase())
              }}
              onBlur={() => {
                if (!applyHex(hexDraft)) setHexDraft(value)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (!applyHex(hexDraft)) setHexDraft(value)
                } else if (e.key === 'Escape') {
                  e.stopPropagation()
                  setOpen(false)
                }
              }}
            />
            <label className="re-col-native-btn" title="Colour wheel">
              <input
                type="color"
                aria-label={`${label} picker`}
                className="re-col-native-input"
                value={value}
                onChange={(e) => onWheelPick(e.target.value.toLowerCase())}
              />
              <span>Pick</span>
            </label>
            {hasEyeDropper && (
              <button
                type="button"
                className="re-col-dropper"
                aria-label={`Pick ${label} from screen`}
                title="Pick from screen"
                onClick={() => void handleEyeDropper()}
              >
                <Eyedropper size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
