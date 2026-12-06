// The alert editor's left column: every alert event with its looks (variations) and an
// "Add look", in place of an event dropdown (the owner's A2 design). The event on screen is
// open and lists its looks; the others show how many they have, or that they use the plainer look.

import { Plus } from '@phosphor-icons/react'
import { EVENT_KEYS, EVENT_LABEL, looksFor, type AlertDesign, type EventKey } from '@ferrocast/api'
import { cx } from '@ferrocast/ui'
import { EVENT_ICON, conditionText } from './inspector'

const MAX_LOOKS = 10

export function EventList({
  design,
  event,
  look,
  onEvent,
  onLook,
  onAddLook,
}: {
  design: AlertDesign
  event: EventKey
  /** Index of the look on screen within the open event. */
  look: number
  onEvent: (k: EventKey) => void
  onLook: (i: number) => void
  onAddLook: () => void
}) {
  return (
    <nav aria-label="Alert events" className="flex min-h-0 flex-col">
      <div className="flex items-baseline justify-between px-3 pt-3 pb-1.5">
        <h2 className="text-[14px] font-semibold text-text-2">Events</h2>
        <span className="text-[13px] text-text-3">{EVENT_KEYS.length}</span>
      </div>
      <ul className="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 pt-0">
        {EVENT_KEYS.map((k) => {
          const Icon = EVENT_ICON[k]
          const open = k === event
          const own = Boolean(design.content.events[k])
          const looks = looksFor(design, k)
          return (
            <li key={k}>
              <button
                type="button"
                aria-current={open ? 'true' : undefined}
                onClick={() => onEvent(k)}
                className={cx(
                  'fc-press flex min-h-10 w-full items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[15px]',
                  open
                    ? 'bg-surface-3 font-semibold text-text'
                    : 'text-text-2 hover:bg-surface-2 hover:text-text',
                )}
              >
                <Icon
                  size={18}
                  aria-hidden="true"
                  className={open ? 'shrink-0 text-accent-text' : 'shrink-0 text-icon'}
                />
                <span className="min-w-0 flex-1 truncate">{EVENT_LABEL[k]}</span>
                <span className="shrink-0 text-[13px] text-text-3">
                  {own ? (looks.length === 1 ? '1 look' : `${looks.length} looks`) : 'plain'}
                </span>
              </button>
              {open && (
                <ul
                  aria-label={`${EVENT_LABEL[k]} looks`}
                  className="m-0 mt-0.5 mb-1 ml-5 flex list-none flex-col gap-0.5 border-l border-line pl-2"
                >
                  {looks.map((v, i) => (
                    <li key={v.id}>
                      <button
                        type="button"
                        aria-pressed={i === look}
                        title={conditionText(v.condition)}
                        onClick={() => onLook(i)}
                        className={cx(
                          'fc-press flex min-h-9 w-full items-center gap-2 rounded-[8px] px-2 text-left text-[14.5px]',
                          i === look
                            ? 'fc-picked font-semibold'
                            : 'text-text-2 hover:bg-surface-2 hover:text-text',
                        )}
                      >
                        <span className="min-w-0 flex-1 truncate">{v.name}</span>
                        {v.condition && (
                          <span className="shrink-0 truncate text-[13px] opacity-80">
                            {conditionText(v.condition)}
                          </span>
                        )}
                      </button>
                    </li>
                  ))}
                  {looks.length < MAX_LOOKS && (
                    <li>
                      <button
                        type="button"
                        onClick={onAddLook}
                        className="fc-press flex min-h-9 w-full items-center gap-2 rounded-[8px] px-2 text-left text-[14.5px] text-text-3 hover:bg-surface-2 hover:text-text"
                      >
                        <Plus size={14} aria-hidden="true" />
                        Add look
                      </button>
                    </li>
                  )}
                </ul>
              )}
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
