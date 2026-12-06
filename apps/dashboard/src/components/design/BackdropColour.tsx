// The preview's flat background colour: a swatch and a hex field. A colour that is not one is
// refused in words, and the stage keeps the last good colour.

import { useEffect, useId, useState } from 'react'
import { cx } from '@ferrocast/ui'
import { parseHex } from '../../lib/backdrop-colour'

export function BackdropColour({
  value,
  onChange,
  className,
}: {
  value: string
  onChange: (hex: string) => void
  className?: string
}) {
  const [text, setText] = useState(value)
  const [bad, setBad] = useState(false)
  const errId = useId()
  useEffect(() => {
    setText(value)
    setBad(false)
  }, [value])
  const commit = () => {
    const hex = parseHex(text)
    if (!hex) {
      setBad(true)
      return
    }
    setBad(false)
    onChange(hex)
  }
  return (
    <div className={cx('flex flex-col gap-1', className)}>
      <div className="flex items-center gap-1.5 rounded-control border border-line-strong bg-surface-2 p-1 pl-1.5">
        <input
          type="color"
          aria-label="Pick backdrop colour"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="size-6 shrink-0 cursor-pointer rounded-[6px] border border-line bg-transparent p-0"
        />
        <input
          type="text"
          aria-label="Backdrop colour"
          aria-invalid={bad || undefined}
          aria-describedby={bad ? errId : undefined}
          data-keep-placeholder
          placeholder="#181818"
          value={text}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => {
            setText(e.target.value)
            setBad(false)
          }}
          onBlur={() => parseHex(text) && commit()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              commit()
            }
          }}
          className="h-6 w-[84px] rounded-[6px] bg-transparent px-1.5 font-mono text-[13px] text-text outline-none focus-visible:shadow-[var(--fc-focus)]"
        />
      </div>
      {bad && (
        <p id={errId} role="alert" className="m-0 text-[13px] text-danger">
          That isn’t a colour. Try one like #336699.
        </p>
      )}
    </div>
  )
}
