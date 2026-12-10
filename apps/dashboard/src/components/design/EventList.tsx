// The alert editor's left column: every alert event with its looks (variations) and an
// "Add look", in place of an event dropdown (the owner's A2 design). The event on screen is
// open and lists its looks; the others show how many they have, or that they use the plainer look.

import { ArrowDown, ArrowUp, PencilSimple, Plus, Trash, Warning } from '@phosphor-icons/react'
import {
  EVENT_LABEL,
  looksFor,
  type AlertDesign,
  type AlertRule,
  type DesignVariation,
  type EventKey,
} from '@ferrocast/api'
import { useState } from 'react'
import { IconButton, InfoTip, PlatformMark, Skeleton, Switch, cx } from '@ferrocast/ui'
import { YOUTUBE_SUBSCRIBER_INFO, impossibleReason } from '../alerts/platform-events'
import { EVENT_ICON, conditionText, hasOwnName, lookTitles } from './inspector'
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

/** The Custom group at the bottom: rules that are not one of the events above. */
export interface CustomRules {
  rules: AlertRule[]
  /** The rule open in the editor, if one is. */
  selectedId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onRename: (rule: AlertRule) => void
  onDelete: (rule: AlertRule) => void
  onToggle: (rule: AlertRule, next: boolean) => void
  /** The rule being written right now. */
  busy: string | null
}

/**
 * A Move button that has just reached its end of the list turns disabled and drops focus to the
 * page; the keyboard goes to the other direction's button of the same look instead (after the
 * move has been drawn).
 */
function focusMove(lookId: string, dir: 'up' | 'down'): void {
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>(
        `[data-move-look="${CSS.escape(lookId)}"][data-move-dir="${dir}"]`,
      )
      ?.focus(),
  )
}

export function EventList({
  design,
  designLoading = false,
  event,
  look,
  onEvent,
  onLook,
  onAddLook,
  onMoveLook,
  platform,
  onPlatform,
  switches,
  custom,
  ruleEvent,
}: {
  design: AlertDesign | null
  /** True while the design is still loading so the open event reserves its LookList space. */
  designLoading?: boolean | undefined
  /** The event open in the editor; none while a custom rule is. */
  event: EventKey | null
  /** Index of the look on screen within the open event. */
  look: number
  onEvent: (k: EventKey) => void
  onLook: (i: number) => void
  onAddLook: () => void
  /** Moves a special look before/after another (drag, or Move up/down). */
  onMoveLook?: ((fromId: string, toId: string) => void) | undefined
  /** Which platform's alerts are listed. */
  platform: Filter
  onPlatform: (f: Filter) => void
  /** Per-event on/off switches (the Alerts page); the designer lists no switches. */
  switches?: EventSwitches | undefined
  /** The Custom group of rules (the Alerts page); the designer has none. */
  custom?: CustomRules | undefined
  /** The event a custom rule open in the editor answers (its looks are the design's looks for it). */
  ruleEvent?: EventKey | undefined
}) {
  const events = eventsFor(platform)
  // While a custom rule is open, the editor's event is that rule's: its looks are listed under it.
  const openEvent = event ?? ruleEvent ?? 'follow'
  const openLooks = design ? looksFor(design, openEvent) : null
  return (
    <nav aria-label="Alert events" className="flex min-h-0 flex-col">
      <PlatformFilter value={platform} onChange={onPlatform} />
      <div className="flex items-baseline justify-between px-3 pt-2 pb-1.5">
        <h2 className="flex items-center gap-1 text-[14px] font-semibold text-text-2">
          Events
          {platform === 'youtube' && (
            <InfoTip label="Why YouTube has no new-subscriber alert">
              {YOUTUBE_SUBSCRIBER_INFO}
            </InfoTip>
          )}
        </h2>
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
          const open = event !== null && k === event
          const looks = design ? looksFor(design, k) : null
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
              {open &&
                (looks ? (
                  <LookList
                    label={`${EVENT_LABEL[k]} looks`}
                    event={k}
                    looks={looks}
                    look={look}
                    onLook={onLook}
                    onAddLook={onAddLook}
                    onMoveLook={onMoveLook}
                    platform={platform}
                  />
                ) : (
                  designLoading && <LookListPlaceholder />
                ))}
            </li>
          )
        })}
      </ul>
      {custom && (
        <CustomGroup
          custom={custom}
          looks={event === null ? openLooks : null}
          designLoading={designLoading}
          look={look}
          onLook={onLook}
          onAddLook={onAddLook}
          onMoveLook={onMoveLook}
          platform={platform}
          openEvent={openEvent}
        />
      )}
    </nav>
  )
}

function CustomGroup({
  custom,
  looks,
  designLoading = false,
  look,
  onLook,
  onAddLook,
  onMoveLook,
  platform,
  openEvent,
}: {
  custom: CustomRules
  looks: DesignVariation[] | null
  designLoading?: boolean | undefined
  look: number
  onLook: (i: number) => void
  onAddLook: () => void
  onMoveLook?: ((fromId: string, toId: string) => void) | undefined
  platform: Filter
  openEvent: EventKey
}) {
  return (
    <div className="mt-1 flex max-h-[45%] shrink-0 flex-col overflow-y-auto border-t border-line pt-1">
      <div className="flex items-baseline justify-between px-3 pt-2 pb-1.5">
        <h2 className="text-[14px] font-semibold text-text-2">Custom</h2>
        <span className="text-[13px] text-text-3">{custom.rules.length}</span>
      </div>
      {custom.rules.length === 0 && (
        <p className="m-0 px-3 pb-1 text-[14px] text-text-3">No custom rules yet.</p>
      )}
      <ul aria-label="Custom rules" className="m-0 flex list-none flex-col gap-0.5 p-1.5 pt-0">
        {custom.rules.map((r) => {
          const open = r.id === custom.selectedId
          return (
            <li key={r.id}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-current={open ? 'true' : undefined}
                  onClick={() => custom.onSelect(r.id)}
                  className={cx(
                    'fc-press flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-[9px] px-2.5 text-left text-[15px]',
                    open
                      ? 'bg-surface-3 font-semibold text-text'
                      : 'text-text-2 hover:bg-surface-2 hover:text-text',
                    !r.enabled && 'opacity-60',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate" title={r.name}>
                    {r.name}
                  </span>
                </button>
                <span className="shrink-0 pr-1">
                  <Switch
                    hideLabel
                    checked={r.enabled}
                    disabled={custom.busy === r.id}
                    label={`${r.name} alerts`}
                    onChange={(next) => custom.onToggle(r, next)}
                  />
                </span>
              </div>
              {open && (
                <div className="flex items-center gap-1 pb-1 pl-2.5">
                  <IconButton
                    size="sm"
                    variant="ghost"
                    label={`Rename ${r.name}`}
                    onClick={() => custom.onRename(r)}
                  >
                    <PencilSimple size={15} />
                  </IconButton>
                  <IconButton
                    size="sm"
                    variant="danger-ghost"
                    label={`Delete ${r.name}`}
                    onClick={() => custom.onDelete(r)}
                  >
                    <Trash size={15} />
                  </IconButton>
                </div>
              )}
              {open &&
                (looks ? (
                  <LookList
                    label={`${r.name} looks`}
                    event={openEvent}
                    looks={looks}
                    look={look}
                    onLook={onLook}
                    onAddLook={onAddLook}
                    onMoveLook={onMoveLook}
                    platform={platform}
                  />
                ) : (
                  designLoading && <LookListPlaceholder />
                ))}
            </li>
          )
        })}
      </ul>
      <button
        type="button"
        onClick={custom.onNew}
        className="fc-press mx-1.5 mb-1.5 flex min-h-9 items-center gap-2 rounded-[8px] px-2.5 text-left text-[14.5px] text-text-3 hover:bg-surface-2 hover:text-text"
      >
        <Plus size={14} aria-hidden="true" />
        New rule
      </button>
    </div>
  )
}

function LookListPlaceholder() {
  return (
    <div
      aria-hidden="true"
      data-testid="event-looks-placeholder"
      className="mt-0.5 mb-1 ml-5 flex flex-col gap-0.5 border-l border-line pl-2"
    >
      <Skeleton className="h-9 w-full rounded-[8px]" />
      <Skeleton className="h-9 w-full rounded-[8px]" />
    </div>
  )
}

function LookList({
  label,
  event,
  looks,
  look,
  onLook,
  onAddLook,
  onMoveLook,
  platform,
}: {
  label: string
  event: EventKey
  looks: DesignVariation[]
  look: number
  onLook: (i: number) => void
  onAddLook: () => void
  onMoveLook?: ((fromId: string, toId: string) => void) | undefined
  platform: Filter
}) {
  const [dragId, setDragId] = useState<string | null>(null)
  const [overId, setOverId] = useState<string | null>(null)
  const special = looks.filter((x) => x.condition !== null)
  const titles = lookTitles(looks)
  return (
    <ul
      aria-label={label}
      className="m-0 mt-0.5 mb-1 ml-5 flex list-none flex-col gap-0.5 border-l border-line pl-2"
    >
      {looks.map((v, i) => {
        const title = titles[i] ?? v.name
        const never = impossibleReason(v.condition, event)
        const si = special.findIndex((x) => x.id === v.id)
        const movable = onMoveLook !== undefined && si !== -1 && special.length > 1
        return (
          <li
            key={v.id}
            className={cx(
              'flex items-center gap-0.5',
              overId === v.id && 'rounded-[8px] ring-2 ring-accent',
            )}
            draggable={movable}
            onDragStart={(e) => {
              if (!movable) return
              setDragId(v.id)
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', v.id)
            }}
            onDragOver={(e) => {
              if (!movable || !dragId || dragId === v.id) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              if (overId !== v.id) setOverId(v.id)
            }}
            onDragLeave={() => overId === v.id && setOverId(null)}
            onDrop={(e) => {
              e.preventDefault()
              const from = dragId || e.dataTransfer.getData('text/plain')
              setDragId(null)
              setOverId(null)
              if (movable && from && from !== v.id) onMoveLook?.(from, v.id)
            }}
            onDragEnd={() => {
              setDragId(null)
              setOverId(null)
            }}
          >
            <button
              type="button"
              aria-pressed={i === look}
              title={never ? `This look never plays: ${never}` : conditionText(v.condition)}
              onClick={() => onLook(i)}
              className={cx(
                'fc-press flex min-h-9 w-full items-center gap-2 rounded-[8px] px-2 text-left text-[14.5px]',
                i === look
                  ? 'fc-picked font-semibold'
                  : 'text-text-2 hover:bg-surface-2 hover:text-text',
              )}
            >
              <span className="min-w-0 flex-1 truncate">{title}</span>
              {never && (
                <span
                  role="img"
                  aria-label={`This look never plays: ${never}`}
                  data-testid="look-never-plays"
                  className="flex shrink-0 items-center text-warn"
                >
                  <Warning size={14} weight="fill" aria-hidden="true" />
                </span>
              )}
              {hasOwnName(v) && withoutPlatform(v.condition) && !(movable && i === look) && (
                <span className="max-w-[45%] shrink-0 truncate text-[13px] opacity-80">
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
            {movable && i === look && (
              <span className="flex shrink-0 items-center">
                <IconButton
                  size="xs"
                  variant="ghost"
                  label={`Move ${title || 'look'} up`}
                  disabled={si === 0}
                  data-move-look={v.id}
                  data-move-dir="up"
                  onClick={() => {
                    onMoveLook?.(v.id, special[si - 1]!.id)
                    // At the top it can only go down: focus goes there, not to the page.
                    if (si - 1 === 0) focusMove(v.id, 'down')
                  }}
                >
                  <ArrowUp size={13} />
                </IconButton>
                <IconButton
                  size="xs"
                  variant="ghost"
                  label={`Move ${title || 'look'} down`}
                  disabled={si === special.length - 1}
                  data-move-look={v.id}
                  data-move-dir="down"
                  onClick={() => {
                    onMoveLook?.(v.id, special[si + 1]!.id)
                    if (si + 1 === special.length - 1) focusMove(v.id, 'up')
                  }}
                >
                  <ArrowDown size={13} />
                </IconButton>
              </span>
            )}
          </li>
        )
      })}
      {looks.length < MAX_LOOKS && (
        <li className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onAddLook}
            className="fc-press flex min-h-9 min-w-0 flex-1 items-center gap-2 rounded-[8px] px-2 text-left text-[14.5px] text-text-3 hover:bg-surface-2 hover:text-text"
          >
            <Plus size={14} aria-hidden="true" />
            {platform !== 'all' && EVENT_SOURCES[event].includes(platform)
              ? `Add look for ${FILTER_LABEL[platform]}`
              : 'Add look'}
          </button>
          <InfoTip label="About looks">
            A look can play instead of the normal one when something matches, e.g. a tip over ₹500
            or a sub with a message. The normal look plays when nothing matches.
          </InfoTip>
        </li>
      )}
    </ul>
  )
}
