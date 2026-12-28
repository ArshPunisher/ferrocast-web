// The side of the moment on screen: its title, why it was picked, layout, captions and Edit.

import { useEffect, useRef, useState } from 'react'
import {
  ChatsCircle,
  Gift,
  HandCoins,
  Scissors,
  SlidersHorizontal,
  Smiley,
  Sparkle,
  SpeakerHigh,
  Swatches,
  Star,
  UsersThree,
  Quotes,
  type Icon,
} from '@phosphor-icons/react'
import {
  ApiError,
  type ReelDoc,
  type ReelSummary,
  type ReelsApi,
  type WhyKind,
} from '@ferrocast/api'
import { Dialog, Skeleton, cx } from '@ferrocast/ui'
import { useAction } from '../../../lib/hooks'
import { go } from '../../../lib/router'
import { ProChip } from '../../pro/ProChip'
import type { LayoutPreset } from '../core/ops'
import { CAPTION_LOOKS, LAYOUTS, captionLook, type CaptionLook } from './looks'

const WHY: Record<WhyKind, Icon> = {
  chat_spike: ChatsCircle,
  big_tip: HandCoins,
  raid: UsersThree,
  gifted_subs: Gift,
  clip_that: Scissors,
  loud: SpeakerHigh,
  laugh: Smiley,
  words: Quotes,
  manual: Star,
  busy: SpeakerHigh,
}

/** Mouse clicks don't take the focus, so Space and the arrows keep working afterwards. A title
 * being typed is left first, so it is saved to the moment it was typed for. */
export const noFocus = (e: { preventDefault: () => void }) => {
  e.preventDefault()
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
}

export type CaptionsState =
  | { kind: 'ready' }
  /** No speech model: offered here, with its download. */
  | { kind: 'no-model'; busy: boolean; percent: number | null; onGet: () => void }
  | { kind: 'writing' }

export function InfoPanel({
  api,
  reel,
  doc,
  pro,
  captions,
  onTitle,
  onLayout,
  onCaptions,
  onEdit,
}: {
  api: ReelsApi
  reel: ReelSummary
  doc: ReelDoc | null
  pro: boolean
  captions: CaptionsState
  onTitle: (title: string) => void
  onLayout: (l: LayoutPreset) => void
  onCaptions: (c: CaptionLook) => void
  onEdit: () => void
}) {
  const saved = doc?.title ?? reel.title
  const [draft, setDraft] = useState(saved)
  const [ideas, setIdeas] = useState<string[]>([])
  const [looking, setLooking] = useState(false)
  const { busy, run } = useAction()
  const reelIdRef = useRef(reel.id)
  reelIdRef.current = reel.id
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  useEffect(() => setDraft(saved), [saved, reel.id])
  useEffect(() => setIdeas([]), [reel.id])
  const commit = () => {
    const next = draft.trim()
    if (!doc || !next) setDraft(saved)
    else if (next !== saved) onTitle(next)
  }
  const smart = async () => {
    if (!pro) return go({ name: 'plans' })
    const requestedId = reel.id
    const r = await run(
      'smart',
      () =>
        api.smart(requestedId).catch((e: unknown) => {
          if (e instanceof ApiError && e.status === 402) go({ name: 'plans' })
          throw e
        }),
      { once: true },
    )
    if (r && alive.current && reelIdRef.current === requestedId) setIdeas(r.titles)
  }
  const layout = doc?.main[0]?.layout.kind
  const look = captionLook(doc?.captions ?? null)
  // Layout and captions: in the panel on a wide window, in the Look sheet on a narrow one.
  const choices = (id: string) => (
    <>
      <h3 id={`${id}-layout`}>Layout</h3>
      <div className="rv-grid" role="group" aria-labelledby={`${id}-layout`}>
        {LAYOUTS.map((l) => (
          <button
            key={l.value}
            type="button"
            className="rv-card"
            aria-pressed={layout === l.value}
            disabled={!doc}
            onMouseDown={noFocus}
            onClick={() => onLayout(l.value)}
          >
            <span className={cx('rv-mini', `rv-m-${l.value}`)} aria-hidden="true">
              <i />
              <i />
            </span>
            <span className="rv-nm">{l.label}</span>
          </button>
        ))}
      </div>
      <h3 id={`${id}-captions`}>Captions</h3>
      {captions.kind === 'no-model' && !doc?.captions ? (
        <button
          type="button"
          className="rv-soft rv-wide rv-model"
          disabled={captions.busy}
          onClick={captions.onGet}
        >
          {captions.busy
            ? `Getting the speech model${captions.percent === null ? '' : `, ${captions.percent}%`}`
            : 'Get the speech model for captions'}
        </button>
      ) : (
        <div className="rv-grid" role="group" aria-labelledby={`${id}-captions`}>
          {CAPTION_LOOKS.map((c) => (
            <button
              key={c.value}
              type="button"
              className="rv-card"
              data-look={c.value}
              aria-pressed={look === c.value}
              disabled={!doc || captions.kind === 'writing'}
              onMouseDown={noFocus}
              onClick={() => onCaptions(c.value)}
            >
              <span className="rv-demo" aria-hidden="true">
                no <b>way</b>
              </span>
              <span className="rv-nm">{c.label}</span>
            </button>
          ))}
        </div>
      )}
      {captions.kind === 'writing' && (
        <p role="status" className="rv-note">
          Writing the captions
        </p>
      )}
    </>
  )
  return (
    <>
      <aside className="rv-info" aria-label="This moment">
        <div className="rv-info-scroll">
          <div className="rv-titlerow">
            <input
              className="rv-title"
              aria-label="Title"
              value={draft}
              maxLength={100}
              disabled={!doc}
              autoComplete="off"
              onChange={(e) => setDraft(e.target.value)}
              onBlur={commit}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                  e.currentTarget.blur()
                }
              }}
            />
            <button
              type="button"
              className="rv-smart"
              disabled={busy === 'smart'}
              aria-busy={busy === 'smart'}
              onClick={() => void smart()}
            >
              <Sparkle size={18} aria-hidden="true" />
              <span>Smart</span>
              {!pro && <ProChip />}
            </button>
          </div>
          {ideas.length > 0 && (
            <ul className="rv-ideas" aria-label="Title ideas">
              {ideas.map((t) => (
                <li key={t}>
                  <button
                    type="button"
                    onClick={() => {
                      onTitle(t)
                      setIdeas([])
                    }}
                  >
                    {t}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <ul className="rv-why" aria-label="Why it was picked">
            {reel.why.map((w, i) => {
              const I = WHY[w.kind] ?? Star
              return (
                <li key={i}>
                  <I size={18} aria-hidden="true" />
                  {w.label}
                </li>
              )
            })}
          </ul>
          {choices('rv')}
        </div>
        <div className="rv-info-foot">
          <button type="button" className="rv-soft rv-lookbtn" onClick={() => setLooking(true)}>
            <Swatches size={20} aria-hidden="true" />
            Look
          </button>
          <button type="button" className="rv-soft rv-wide rv-edit" onClick={onEdit}>
            <SlidersHorizontal size={20} aria-hidden="true" />
            Edit
          </button>
        </div>
      </aside>
      <Dialog open={looking} onClose={() => setLooking(false)} title="Look">
        <div className="rv-look">{choices('rv-sheet')}</div>
      </Dialog>
    </>
  )
}

export function InfoSkeleton() {
  return (
    <div className="rv-info" aria-hidden="true">
      <div className="rv-info-scroll">
        <Skeleton className="h-10 w-full" />
        <div className="rv-why">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </div>
        <div className="rv-grid rv-skel">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-[142px]" />
          ))}
        </div>
      </div>
      <div className="rv-info-foot">
        <Skeleton className="h-10 w-full" />
      </div>
    </div>
  )
}
