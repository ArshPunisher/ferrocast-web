// The alert editor's left column: every alert event with its looks (variations) and an
// "Add look", in place of an event dropdown (the owner's A2 design). The event on screen is
// open and lists its looks; the others show how many they have, or that they use the plainer look.

import { Plus } from '@phosphor-icons/react'
import { EVENT_LABEL, looksFor, type AlertDesign, type EventKey } from '@ferrocast/api'
import { PlatformMark, Switch, cx } from '@ferrocast/ui'
import { EVENT_ICON, conditionText } from './inspector'
import type { SwitchState } from '../../lib/event-switch'
import { FilterMark, PlatformFilter } from './PlatformFilter'
import {
  EVENT_SOURCES,
  FILTER_LABEL,
  eventsFor,
  onlyOn,
  withoutPlatform,
  type PlatformFilter as Filter,
} from '../../lib/event-platforms'

const MAX_LOOKS = 10

/** The on/off switch beside each event (the alert rules' own `enabled`, see event-switches). */
export interface EventSwitches {
  stateOf: (k: EventKey) => SwitchState
  toggle: (k: EventKey, next: boolean) => void
  /** The event whose switch is being written right now. */
  busy: string | null
}

export function EventList({
  design,
  event,
  look,
  onEvent,
  onLook,
  onAddLook,
  platform,
  onPlatform,
  switches,
}: {
  design: AlertDesign
  event: EventKey
  /** Index of the look on screen within the open event. */
  look: number
  onEvent: (k: EventKey) => void
  onLook: (i: number) => void
  onAddLook: () => void
  /** Which platform's alerts are listed. */
  platform: Filter
  onPlatform: (f: Filter) => void
  /** Per-event on/off switches (the Alerts page); the designer lists no switches. */
  switches?: EventSwitches | undefined
}) {
  const events = eventsFor(platform)
  return (
    <nav aria-label="Alert events" className="flex min-h-0 flex-col">
      <PlatformFilter value={platform} onChange={onPlatform} />
      <div className="flex items-baseline justify-between px-3 pt-2 pb-1.5">
        <h2 className="text-[14px] font-semibold text-text-2">Events</h2>
        <span className="text-[13px] text-text-3">{events.length}</span>
      </div>
      {events.length === 0 && (
        <p className="m-0 px-3 py-2 text-[14px] text-text-3">
          {platform === 'facebook'
            ? 'Facebook sends chat only, no alerts yet.'
            : 'No alerts for this platform.'}
        </p>
      )}
      <ul className="m-0 flex min-h-0 list-none flex-col gap-0.5 overflow-y-auto overscroll-contain p-1.5 pt-0">
        {events.map((k) => {
          const Icon = EVENT_ICON[k]
          const open = k === event
          const looks = looksFor(design, k)
          const sw = switches?.stateOf(k)
          return (
            <li key={k}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-current={open ? 'true' : undefined}
                  onClick={() => onEvent(k)}
                  className={cx(
                    'fc-press flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[15px]',
                    open
                      ? 'bg-surface-3 font-semibold text-text'
                      : 'text-text-2 hover:bg-surface-2 hover:text-text',
                    sw?.state === 'off' && 'opacity-60',
                  )}
                >
                  <Icon
                    size={18}
                    aria-hidden="true"
                    className={open ? 'shrink-0 text-accent-text' : 'shrink-0 text-icon'}
                  />
                  <span className="min-w-0 flex-1 truncate">{EVENT_LABEL[k]}</span>
                  <span className="flex shrink-0 items-center gap-1" data-testid="event-platforms">
                    {EVENT_SOURCES[k].map((src) => (
                      <PlatformMark key={src} platform={src} size={14} />
                    ))}
                  </span>
                </button>
                {sw && sw.state !== 'none' && (
                  <span className="shrink-0 pr-1">
                    <Switch
                      hideLabel
                      checked={sw.state === 'mixed' ? 'mixed' : sw.state === 'on'}
                      disabled={switches?.busy === k}
                      label={`${EVENT_LABEL[k]} alerts`}
                      describedBy={sw.hint || sw.note ? `sw-note-${k}` : undefined}
                      onChange={(next) => switches?.toggle(k, next)}
                    />
                  </span>
                )}
              </div>
              {sw && (sw.hint || sw.note) && (
                <p
                  id={`sw-note-${k}`}
                  data-testid={`switch-note-${k}`}
                  className="m-0 px-2.5 pb-1 text-[12px] leading-snug text-text-3"
                >
                  {sw.hint ?? sw.note}
                </p>
              )}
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
                        {withoutPlatform(v.condition) && (
                          <span className="shrink-0 truncate text-[13px] opacity-80">
                            {conditionText(withoutPlatform(v.condition))}
                          </span>
                        )}
                        <span className="flex shrink-0 items-center" data-testid="look-platform">
                          {onlyOn(v.condition) ? (
                            <PlatformMark platform={onlyOn(v.condition)!} size={14} />
                          ) : (
                            <FilterMark filter="all" size={14} />
                          )}
                        </span>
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
                        {platform !== 'all' && EVENT_SOURCES[k].includes(platform)
                          ? `Add look for ${FILTER_LABEL[platform]}`
                          : 'Add look'}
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
