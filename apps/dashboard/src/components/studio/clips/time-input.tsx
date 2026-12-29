// A time typed as "1:02.5": it keeps what is typed until it is left, then says if it isn't a
// time (and goes back to the last good one) instead of changing under the cursor.

import { useEffect, useRef, useState, type RefObject } from 'react'
import { clock, parseClock } from '@ferrocast/api'
import { Field, Input, cx } from '@ferrocast/ui'

export function TimeInput({
  label,
  value,
  onCommit,
  hint,
  max,
  disabled,
  compact = false,
  className,
  inputRef,
  onError,
}: {
  label: string
  /** ms. */
  value: number
  onCommit: (ms: number) => void
  hint?: string
  /** The longest time that makes sense (the clip's length). */
  max?: number | null
  disabled?: boolean
  /** Compact inline field without wrapper label (uses `aria-label` and `onError`). */
  compact?: boolean
  className?: string
  inputRef?: RefObject<HTMLInputElement | null>
  onError?: (error: string | null) => void
}) {
  const [text, setText] = useState(clock(value))
  const [error, setError] = useState<string | null>(null)
  const hadError = useRef(false)
  const reportError = (msg: string | null) => {
    setError(msg)
    if (msg !== null || hadError.current) {
      hadError.current = msg !== null
      onError?.(msg)
    }
  }
  // Follows the value when it changes from outside (the trim handle), not while typing.
  useEffect(() => {
    setText(clock(value))
    if (hadError.current) {
      hadError.current = false
      setError(null)
      onError?.(null)
    } else {
      setError(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  const commit = () => {
    const ms = parseClock(text)
    if (ms === null) {
      reportError('Type a time like 1:02.5')
      setText(clock(value))
      return
    }
    if (max != null && ms > max) {
      reportError(`The clip is only ${clock(max)} long.`)
      setText(clock(value))
      return
    }
    reportError(null)
    if (ms !== value) onCommit(ms)
    else setText(clock(ms))
  }
  if (compact) {
    return (
      <input
        ref={inputRef}
        aria-label={label}
        aria-invalid={error ? true : undefined}
        value={text}
        inputMode="decimal"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        className={cx('cw-tm-input', className)}
        onChange={(e) => {
          setText(e.target.value)
          if (error) reportError(null)
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            commit()
          }
        }}
      />
    )
  }
  return (
    <Field label={label} error={error} {...(hint ? { hint } : {})} className="min-w-0">
      {(p) => (
        <Input
          {...p}
          ref={inputRef}
          value={text}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          disabled={disabled}
          className={cx('font-mono tabular-nums', className)}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
        />
      )}
    </Field>
  )
}
