// The Store's pack window (owner's pick "A", 6 Dec): a big dark picture of the pack on the left
// with a row of scene thumbnails under it, the pack's details on the right. It shows only what the
// pack really is: no version, licence, fingerprint or link text.

import { useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import {
  BellRinging,
  ChatCircleText,
  ChartLineUp,
  DeviceMobile,
  DownloadSimple,
  Gauge,
  Heart,
  LinkSimple,
  LockKey,
  Monitor,
  SealCheck,
  SquaresFour,
  Star,
  Stack,
  X,
} from '@phosphor-icons/react'
import { storeNeedsAppText, type StoreCreator, type StoreItem } from '@ferrocast/api'
import { Button, Dialog, IconButton, cx } from '@ferrocast/ui'
import { canWords } from '../plugins-settings'
import {
  isNewItem,
  orientationsOf,
  perfLine,
  relatedItems,
  shotsFor,
  whatYouGet,
  type GetIcon,
  type Orientation,
  type Shot,
} from '../../lib/store-detail'
import type { LocalPerfReport } from '../../lib/store-perf'
import { StoreDetailPreview, useStorePictures } from './StorePreviews'

export interface StoreDetailModalProps {
  item: StoreItem
  /** The whole catalog, for "More like this". */
  items: StoreItem[]
  creator: StoreCreator | undefined
  perf: LocalPerfReport | null
  busy: boolean
  saved: boolean
  onToggleSaved: () => void
  onCopyLink: () => void
  onInstall: () => void
  onUpdate: () => void
  onUninstall: () => void
  onOpenItem: (id: string) => void
  onOpenCreator: () => void
  onClose: () => void
}

const TYPE_LABEL: Record<StoreItem['kind'], string> = {
  theme: 'Theme pack',
  alert: 'Alert pack',
  widget: 'Widget',
  overlay: 'Overlay scene',
  plugin: 'Plugin',
}

const TILE_ICON: Record<GetIcon, typeof Stack> = {
  scenes: SquaresFour,
  alerts: BellRinging,
  chat: ChatCircleText,
  vertical: DeviceMobile,
  widget: ChartLineUp,
  overlay: Stack,
  locked: LockKey,
}

export function StoreDetailModal(p: StoreDetailModalProps) {
  return (
    <Dialog open onClose={p.onClose} title={p.item.title} size="gallery" bare>
      {/* A new pack resets the picture, the shape and the failed-picture list. */}
      <Body key={p.item.id} {...p} />
    </Dialog>
  )
}

function Body({
  item,
  items,
  creator,
  perf,
  busy,
  saved,
  onToggleSaved,
  onCopyLink,
  onInstall,
  onUpdate,
  onUninstall,
  onOpenItem,
  onOpenCreator,
  onClose,
}: StoreDetailModalProps) {
  const needsApp = storeNeedsAppText(item)
  const related = useMemo(() => relatedItems(item, items), [item, items])
  const tiles = useMemo(() => whatYouGet(item), [item])
  return (
    <div data-testid="store-item-detail" className="relative flex min-h-0 flex-1 flex-col">
      {/* The window scrolls on a phone; Close stays put on top of it. */}
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain min-[900px]:grid min-[900px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] min-[900px]:overflow-hidden">
        <Stage item={item} />
        <div className="flex shrink-0 flex-col gap-5 px-5 pt-6 pb-5 min-[900px]:min-h-0 min-[900px]:shrink min-[900px]:overflow-y-auto min-[900px]:px-[30px] min-[900px]:pt-[30px] min-[900px]:pb-6">
          <div>
            <h2 className="pr-12 font-display text-[30px] leading-[1.1] font-bold tracking-[-0.02em] text-text">
              {item.title}
            </h2>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-text-2">
              {creator && (
                <button
                  type="button"
                  onClick={onOpenCreator}
                  className="inline-flex items-center gap-1.5 rounded-sm font-semibold text-accent-text hover:underline focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
                >
                  {creator.verified && <SealCheck size={16} weight="fill" aria-hidden="true" />}
                  {creator.name}
                  {creator.verified && <span className="sr-only">, verified</span>}
                </button>
              )}
              <span>
                {item.kind === 'plugin' && item.plugin_kind === 'effect'
                  ? 'Shader'
                  : TYPE_LABEL[item.kind]}
              </span>
              {isNewItem(item) && (
                <span className="inline-flex items-center gap-1">
                  <Star
                    size={14}
                    weight="fill"
                    className="text-[var(--fc-accent)]"
                    aria-hidden="true"
                  />
                  New
                </span>
              )}
            </div>
          </div>

          <p className="text-[15px] leading-[1.45] text-text">{item.summary}</p>

          {item.kind === 'plugin' && (
            <p className="rounded-control border border-line bg-surface-2 p-3.5 text-[13.5px] text-text-2">
              {canWords(item.plugin_actions) ??
                'Shader effect only: runs on GPU with zero stream or account permissions.'}
            </p>
          )}

          <div className="flex gap-2.5">
            {item.installed_version ? (
              <>
                {item.update_available &&
                  (needsApp ? (
                    <Button variant="secondary" size="lg" disabled className="flex-1">
                      {needsApp}
                    </Button>
                  ) : (
                    <Button
                      variant="primary"
                      size="lg"
                      busy={busy}
                      onClick={onUpdate}
                      className="flex-1"
                    >
                      Update
                    </Button>
                  ))}
                <Button
                  variant="danger"
                  size="lg"
                  disabled={busy}
                  onClick={onUninstall}
                  className={item.update_available ? undefined : 'flex-1'}
                >
                  Uninstall
                </Button>
              </>
            ) : needsApp ? (
              <Button variant="secondary" size="lg" disabled className="flex-1">
                {needsApp}
              </Button>
            ) : (
              <Button
                variant="primary"
                size="lg"
                busy={busy}
                onClick={onInstall}
                className="flex-1"
                icon={<DownloadSimple size={20} weight="bold" aria-hidden="true" />}
              >
                {busy ? 'Installing…' : 'Install'}
              </Button>
            )}
            <IconButton
              label="Save"
              variant="outline"
              size="lg"
              aria-pressed={saved}
              onClick={onToggleSaved}
            >
              <Heart size={20} weight={saved ? 'fill' : 'regular'} aria-hidden="true" />
            </IconButton>
            <IconButton label="Copy link" variant="outline" size="lg" onClick={onCopyLink}>
              <LinkSimple size={20} aria-hidden="true" />
            </IconButton>
          </div>

          {tiles.length > 0 && (
            <section aria-labelledby="store-get">
              <p id="store-get" className="mb-2.5 text-[13px] font-bold text-text-2">
                What you get
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                {tiles.map((t) => {
                  const Icon = TILE_ICON[t.icon]
                  return (
                    <div
                      key={t.title}
                      data-testid="store-get-tile"
                      className="flex items-center gap-2.5 rounded-[12px] bg-surface-2 p-3 font-semibold text-text"
                    >
                      <Icon size={22} className="shrink-0 text-accent-text" aria-hidden="true" />
                      <span className="min-w-0">
                        {t.title}
                        <small className="block text-[13px] font-medium text-text-2">
                          {t.note}
                        </small>
                      </span>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {perf && (
            <section aria-labelledby="store-perf">
              <p id="store-perf" className="mb-2.5 text-[13px] font-bold text-text-2">
                Runs smooth on this PC
              </p>
              <div className="flex items-center gap-2.5 font-semibold text-text">
                <Gauge
                  size={22}
                  weight="fill"
                  aria-hidden="true"
                  className={
                    perf.tier === 'light'
                      ? 'text-ok'
                      : perf.tier === 'balanced'
                        ? 'text-accent-text'
                        : 'text-warn'
                  }
                />
                {perfLine(perf.tier)}
              </div>
            </section>
          )}

          {related.length > 0 && (
            <section
              aria-labelledby="store-related"
              className="mt-auto"
              data-testid="store-related"
            >
              <p id="store-related" className="mb-2.5 text-[13px] font-bold text-text-2">
                More like this
              </p>
              <div className="grid grid-cols-4 gap-2.5">
                {related.map((r) => (
                  <RelatedTile key={r.id} item={r} onOpen={() => onOpenItem(r.id)} />
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="fc-press absolute top-3 right-3 grid size-10 place-items-center rounded-full bg-white/92 text-[#14171d] shadow-[0_2px_8px_rgb(0_0_0/0.15)] hover:bg-white focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none min-[900px]:top-4 min-[900px]:right-4"
      >
        <X size={20} aria-hidden="true" />
      </button>
    </div>
  )
}

/** The dark side: the shape switch, the big picture and the thumbnails. */
function Stage({ item }: { item: StoreItem }) {
  const pictures = useStorePictures(item)
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const shown = useMemo(() => pictures.filter((p) => !failed.has(p.url)), [pictures, failed])
  const live = item.preview.design?.kind === 'alert' || !!item.preview.custom_alert
  const shapes = orientationsOf(shown)
  const [shape, setShape] = useState<Orientation>('landscape')
  const activeShape: Orientation = shapes.includes(shape) ? shape : (shapes[0] ?? 'landscape')
  const shots = useMemo(() => shotsFor(shown, activeShape), [shown, activeShape])
  const [picked, setPicked] = useState<string | null>(null)
  const index = Math.max(
    0,
    shots.findIndex((s) => s.key === picked),
  )
  const current: Shot | undefined = shots[index]
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const fail = (url: string) => setFailed((prev) => new Set(prev).add(url))

  if (live || shown.length === 0 || !current) {
    return (
      <div
        data-testid="store-stage"
        className="flex shrink-0 flex-col justify-center bg-[#0f1218] p-4 min-[900px]:min-h-0 min-[900px]:shrink min-[900px]:overflow-y-auto min-[900px]:p-[22px]"
      >
        <div className="overflow-hidden rounded-[14px]">
          <StoreDetailPreview item={item} />
        </div>
      </div>
    )
  }

  const move = (e: KeyboardEvent, to: number) => {
    e.preventDefault()
    const n = shots.length
    const at = ((to % n) + n) % n
    const next = shots[at]
    if (!next) return
    setPicked(next.key)
    // A thumbnail that is not the chosen one can take focus too (tabIndex -1), so no wait for the render.
    tabRefs.current[at]?.focus()
  }
  const onKey = (e: KeyboardEvent) => {
    // From the thumbnail that has focus (a click or Tab put it there), not only the chosen one.
    const at = tabRefs.current.findIndex((t) => t === e.target)
    const from = at < 0 ? index : at
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') move(e, from + 1)
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') move(e, from - 1)
    else if (e.key === 'Home') move(e, 0)
    else if (e.key === 'End') move(e, shots.length - 1)
  }

  return (
    <div
      data-testid="store-stage"
      className="relative flex shrink-0 flex-col justify-center gap-4 bg-[#0f1218] p-4 pt-[64px] min-[900px]:min-h-0 min-[900px]:shrink min-[900px]:p-[22px]"
    >
      {shapes.length > 1 && (
        <div className="absolute top-3 left-3 min-[900px]:static min-[900px]:flex min-[900px]:justify-end">
          <div
            role="group"
            aria-label="Preview shape"
            className="inline-flex rounded-full bg-white/10 p-[3px]"
          >
            {(
              [
                ['landscape', 'Wide', Monitor],
                ['vertical', 'Vertical', DeviceMobile],
              ] as const
            ).map(([o, label, Icon]) => {
              if (!shapes.includes(o)) return null
              const on = activeShape === o
              return (
                <button
                  key={o}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setShape(o)}
                  className={cx(
                    'inline-flex h-[30px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                    on ? 'bg-white text-[#14171d]' : 'text-[#d9dee7] hover:text-white',
                  )}
                >
                  <Icon size={15} aria-hidden="true" />
                  {label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div
        data-testid="store-shot"
        // With one picture there are no tabs: the panel is just a frame round the named image.
        {...(shots.length > 1
          ? { role: 'tabpanel', id: 'store-shot', 'aria-labelledby': `store-tab-${index}` }
          : {})}
        className="relative aspect-video w-full flex-none overflow-hidden rounded-[14px] bg-black"
      >
        <img
          key={current.url}
          src={current.url}
          alt={`${item.title}, ${current.label.toLowerCase()}`}
          decoding="async"
          draggable={false}
          onError={() => fail(current.url)}
          // A vertical shot is shown whole in the wide frame, never cropped.
          className={cx(
            'size-full',
            activeShape === 'vertical' ? 'object-contain' : 'object-cover',
          )}
        />
      </div>

      {shots.length > 1 && (
        <div
          role="tablist"
          aria-label="Scenes"
          onKeyDown={onKey}
          // On a desktop the row shows up to 6 thumbnails side by side (5 scenes and Alerts are 6);
          // narrower windows scroll it sideways.
          style={{ ['--n' as string]: Math.max(5, shots.length) }}
          className="-mx-1 -my-1 flex gap-2.5 overflow-x-auto p-1"
        >
          {shots.map((s, i) => {
            const on = i === index
            return (
              <button
                key={s.url}
                ref={(el) => {
                  tabRefs.current[i] = el
                }}
                type="button"
                role="tab"
                id={`store-tab-${i}`}
                aria-selected={on}
                aria-controls="store-shot"
                tabIndex={on ? 0 : -1}
                onClick={() => setPicked(s.key)}
                className="group w-[34%] shrink-0 text-left focus-visible:outline-none min-[900px]:w-[calc((100%-(var(--n)-1)*10px)/var(--n))]"
              >
                <img
                  src={s.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  onError={() => fail(s.url)}
                  className={cx(
                    'block aspect-video w-full rounded-[9px] bg-black outline-2 outline-offset-2 transition-opacity group-focus-visible:outline-[var(--fc-arc)]',
                    // A vertical shot is shown whole in its wide frame, never cropped.
                    activeShape === 'vertical' ? 'object-contain' : 'object-cover',
                    on
                      ? 'opacity-100 outline-white'
                      : 'opacity-65 outline-transparent hover:opacity-90',
                  )}
                />
                <span
                  className={cx(
                    'mt-1.5 block text-[13px] font-semibold',
                    on ? 'text-white' : 'text-[#c9cfd9]',
                  )}
                >
                  {s.label}
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function RelatedTile({ item, onOpen }: { item: StoreItem; onOpen: () => void }): ReactNode {
  const pictures = useStorePictures(item)
  const [bad, setBad] = useState(false)
  const shot =
    shotsFor(pictures, 'landscape').find((s) => s.key !== 'alert') ??
    shotsFor(pictures, 'landscape')[0]
  const [c0, c1] = item.preview.palette
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group min-w-0 rounded-[10px] text-left focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none"
    >
      {shot && !bad ? (
        <img
          src={shot.url}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setBad(true)}
          className="block aspect-video w-full rounded-[10px] object-cover"
        />
      ) : (
        <span
          aria-hidden="true"
          className="block aspect-video w-full rounded-[10px]"
          style={{ background: `linear-gradient(135deg, ${c0}, ${c1})` }}
        />
      )}
      <span className="mt-1.5 block truncate text-[13px] font-semibold text-text group-hover:underline">
        {item.title}
      </span>
    </button>
  )
}
