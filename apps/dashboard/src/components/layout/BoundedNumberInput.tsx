import { useRef, useState, type ComponentProps } from 'react'
import { Input } from '@ferrocast/ui'

/**
 * Numeric input that holds free-form draft text while focused so clearing or typing
 * multi-digit values does not clamp mid-keystroke; clamps and commits on valid input, Enter, or blur.
 */
export function BoundedNumberInput({
  value,
  min,
  max,
  onCommit,
  commitOnChange = true,
  ...rest
}: {
  value: number
  min: number
  max: number
  onCommit: (next: number) => void
  commitOnChange?: boolean | undefined
} & Omit<ComponentProps<typeof Input>, 'type' | 'value' | 'onChange' | 'min' | 'max'>) {
  const [draft, setDraft] = useState<string | null>(null)
  const cancelledRef = useRef(false)

  const commitDraft = (sourceRaw: string | null) => {
    const raw = (sourceRaw ?? String(value)).trim()
    const parsed = raw === '' ? Number.NaN : Number(raw)
    const base = Number.isFinite(parsed) ? Math.round(parsed) : value
    const next = Math.max(min, Math.min(max, base))
    setDraft(null)
    if (next !== value) onCommit(next)
  }

  return (
    <Input
      {...rest}
      type="number"
      inputMode="numeric"
      min={min}
      max={max}
      value={draft ?? String(value)}
      onFocus={(e) => {
        cancelledRef.current = false
        setDraft(String(value))
        rest.onFocus?.(e)
      }}
      onChange={(e) => {
        const raw = e.target.value
        setDraft(raw)
        if (!commitOnChange) return
        if (raw.trim() === '') return
        const parsed = Number(raw)
        if (!Number.isFinite(parsed)) return
        const rounded = Math.round(parsed)
        if (rounded >= min && rounded <= max && rounded !== value) {
          onCommit(rounded)
        }
      }}
      onKeyDown={(e) => {
        rest.onKeyDown?.(e)
        if (e.defaultPrevented) return
        if (e.key === 'Enter') {
          e.preventDefault()
          commitDraft(draft)
        } else if (e.key === 'Escape' && draft !== null && draft !== String(value)) {
          e.preventDefault()
          e.stopPropagation()
          cancelledRef.current = true
          setDraft(null)
          e.currentTarget.blur()
        }
      }}
      onBlur={(e) => {
        if (cancelledRef.current) {
          cancelledRef.current = false
          setDraft(null)
        } else {
          commitDraft(draft)
        }
        rest.onBlur?.(e)
      }}
    />
  )
}
