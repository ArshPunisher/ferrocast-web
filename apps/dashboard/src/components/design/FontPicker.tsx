// The designer's font picker: the fonts that ship with Ferrocast (SIL Open Font License, no
// font CDN), grouped by style, each shown in its own letters so you pick by eye. Only the
// open group's faces are drawn, so only those files are fetched. Plain buttons with
// aria-pressed, in a labelled group: Tab walks them, Enter or Space picks.

import { useId, useState } from 'react'
import { FONT_GROUPS, fontStack } from '@ferrocast/overlays'
import { cx } from '@ferrocast/ui'

const groupOf = (family: string): string =>
  FONT_GROUPS.find((g) => g.fonts.includes(family))?.id ?? FONT_GROUPS[0]!.id

export function FontPicker({
  value,
  onPick,
  sample = 'Noor 123',
  shownElsewhere = [],
}: {
  /** The font family the look uses now. */
  value: string
  onPick: (family: string) => void
  /** What each tile writes in its own font. */
  sample?: string
  /** Fonts the page already offers as their own tiles (the brand faces): no "not in these groups" note for them. */
  shownElsewhere?: readonly string[]
}) {
  const [open, setOpen] = useState<string>(() => groupOf(value))
  const stylesId = useId()
  const group = FONT_GROUPS.find((g) => g.id === open) ?? FONT_GROUPS[0]!
  const inGroups =
    FONT_GROUPS.some((g) => g.fonts.includes(value)) || shownElsewhere.includes(value)
  return (
    <div className="flex flex-col gap-2.5">
      <div
        role="group"
        aria-labelledby={stylesId}
        className="flex flex-col gap-1.5"
        data-testid="font-styles"
      >
        <span id={stylesId} className="text-[13.5px] font-medium text-text-3">
          Style
        </span>
        <div className="flex flex-wrap gap-1.5">
          {FONT_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={g.id === group.id}
              onClick={() => setOpen(g.id)}
              className={cx(
                'fc-press inline-flex h-9 items-center rounded-full border px-3.5 text-[14px] font-medium focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                g.id === group.id
                  ? 'fc-picked border-transparent'
                  : 'border-line text-text-2 hover:border-line-strong',
              )}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>
      <div
        role="group"
        aria-label={`${group.label} fonts`}
        className="grid grid-cols-2 gap-1.5"
        data-testid="font-tiles"
      >
        {group.fonts.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={value === f}
            onClick={() => onPick(f)}
            className={cx(
              'fc-press flex min-h-[60px] min-w-0 flex-col items-start justify-center gap-1 rounded-[12px] border px-3 py-2 text-left focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
              value === f
                ? 'fc-picked border-transparent'
                : 'border-line bg-surface-2 hover:border-line-strong',
            )}
          >
            <span
              aria-hidden="true"
              translate="no"
              className="w-full truncate text-[22px] leading-tight text-text"
              style={{ fontFamily: fontStack(f) }}
            >
              {sample}
            </span>
            <span translate="no" title={f} className="w-full truncate text-[13px] text-text-3">
              {f}
            </span>
          </button>
        ))}
      </div>
      {!inGroups && (
        <p className="m-0 text-[13px] text-text-3">
          Now using {value}, which is not in these groups.
        </p>
      )}
    </div>
  )
}
