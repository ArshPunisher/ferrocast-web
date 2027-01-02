// Guests (API.md §9.11): links a guest opens to send their camera and mic into the Studio, and
// who's here now. A guest arrives hidden in the scene on air; the streamer shows them.

import { useEffect, useState } from 'react'
import type { EngineItem, StudioGuests } from '@ferrocast/api'
import {
  Copy,
  GridFour,
  LinkSimple,
  PhoneDisconnect,
  Plus,
  QrCode as QrIcon,
  Trash,
} from '@phosphor-icons/react'
import { Button, IconButton, InfoTip, Input, Skeleton, toast } from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { QrCode } from '../../remote'
import { useAction, useResource } from '../../../lib/hooks'
import { useDesk } from './common'

/** How often the list looks for guests joining or leaving while it's open. */
const POLL_MS = 3000

const CAMERA_KINDS = new Set([
  'av_capture_input_v2',
  'av_capture_input',
  'dshow_input',
  'v4l2_input',
  'video_capture_device',
])

export function bentoCandidateIds(
  items: readonly EngineItem[],
  guestSources: readonly string[],
): number[] {
  const guestSet = new Set(guestSources)
  const picked: number[] = []
  for (const it of items) {
    if (it.group) continue
    if (guestSet.has(it.name) || CAMERA_KINDS.has(it.kind)) {
      picked.push(it.id)
      if (picked.length === 6) break
    }
  }
  return picked
}

export function GuestInvites() {
  const { api, scene, items, refresh } = useDesk()
  const { run, busy } = useAction()
  const list = useResource(() => api.guests(), [api])
  const { reload } = list
  useEffect(() => {
    const t = setInterval(() => {
      if (!document.hidden) reload()
    }, POLL_MS)
    return () => clearInterval(t)
  }, [reload])

  const copy = (url: string) =>
    // No clipboard (an insecure page, an old webview): said, like a failed copy.
    void (navigator.clipboard?.writeText(url) ?? Promise.reject(new Error('no clipboard'))).then(
      () => toast({ tone: 'ok', message: 'Link copied. Send it to your guest.' }),
      () =>
        toast({
          tone: 'error',
          message: 'Couldn’t copy the link.',
          hint: 'Select it and copy it by hand.',
        }),
    )

  const make = async (label?: string) => {
    const nextNum = (list.data?.invites.length ?? 0) + 1
    const clean = (label ?? '').trim() || `Guest ${nextNum}`
    const made = await run('make', () => api.createGuestLink(clean))
    if (made) {
      copy(made.url)
      reload()
    }
  }

  const toggleVisible = (item: EngineItem) => {
    void run(
      `vis:${item.id}`,
      async () => {
        await api.editItem(scene, item.id, item.visible ? 'hide' : 'show')
        refresh()
        return true
      },
      { once: true, quiet: false },
    )
  }

  const arrangeBento = (ids: number[]) => {
    if (typeof api.arrangeBento !== 'function') return
    void run(
      'bento',
      async () => {
        await api.arrangeBento(scene, ids)
        refresh()
        toast({ tone: 'ok', message: 'Bento grid applied. Press Undo to revert.' })
        return true
      },
      { once: true, quiet: false },
    )
  }

  if (list.error && !list.data) return <LoadError error={list.error} onRetry={reload} />
  if (!list.data) return <Skeleton className="h-48" />
  return (
    <GuestLists
      {...list.data}
      items={items.data ?? []}
      busy={busy}
      onCopy={copy}
      onMake={(label) => void make(label)}
      onToggleVisible={toggleVisible}
      onArrangeBento={typeof api.arrangeBento === 'function' ? arrangeBento : undefined}
      onRemove={(id) =>
        void run(`rm:${id}`, () => api.removeGuestLink(id), {
          success: 'Link removed. It no longer works.',
        }).then(reload)
      }
      onHangUp={(source) =>
        void run(`bye:${source}`, () => api.hangUpGuest(source), {
          success: `Hung up. ${source} stays in your scenes.`,
        }).then(reload)
      }
    />
  )
}

/** The links and the guests, as they are: what the panel shows. */
export function GuestLists({
  invites,
  guests,
  items = [],
  busy,
  onCopy,
  onMake,
  onRemove,
  onHangUp,
  onToggleVisible,
  onArrangeBento,
}: StudioGuests & {
  items?: EngineItem[]
  busy: string | null
  onCopy: (url: string) => void
  onMake: (label?: string) => void
  onRemove: (id: string) => void
  /** By the guest's source (two guests may share a name). */
  onHangUp: (source: string) => void
  onToggleVisible?: ((item: EngineItem) => void) | undefined
  onArrangeBento?: ((ids: number[]) => void) | undefined
}) {
  const [asking, setAsking] = useState<string | null>(null)
  const [guestLabel, setGuestLabel] = useState('')
  // The link shown as a QR code: a phone that scans it becomes a camera here.
  const [qr, setQr] = useState<string | null>(null)
  const defaultLabel = `Guest ${invites.length + 1}`
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-1">
          <h3 className="m-0 text-[16px] font-bold text-text">Guest links</h3>
          <InfoTip>
            Your guest opens the link in their browser, on a phone or a computer. Their camera comes
            straight to this computer and shows up hidden in this scene, so you choose when they’re
            on stream. A link works for 30 days, or until you remove it.
          </InfoTip>
        </div>
        {invites.length === 0 ? (
          <p className="m-0 text-text-2">No links yet.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {invites.map((i) => (
              <li
                key={i.id}
                className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface-2 py-1.5 pr-1.5 pl-3"
              >
                <LinkSimple size={18} className="shrink-0 text-accent-text" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span
                      className="truncate text-[14.5px] font-semibold text-text"
                      title={i.label || 'Guest'}
                    >
                      {i.label || 'Guest'}
                    </span>
                    {i.expires_ms > i.created_ms && (
                      <span className="shrink-0 text-[12.5px] text-text-3">
                        Expires {new Date(i.expires_ms).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <span className="block truncate font-mono text-[13px] text-text-2" title={i.url}>
                    {i.url}
                  </span>
                </div>
                {asking === i.id ? (
                  // It can't come back: asked once, in place.
                  <>
                    <Button
                      size="sm"
                      variant="danger"
                      busy={busy === `rm:${i.id}`}
                      onClick={() => {
                        setAsking(null)
                        onRemove(i.id)
                      }}
                    >
                      Remove
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setAsking(null)}>
                      Keep
                    </Button>
                  </>
                ) : (
                  <>
                    <IconButton
                      label={qr === i.id ? 'Hide QR code' : 'Show QR code'}
                      size="sm"
                      aria-expanded={qr === i.id}
                      onClick={() => setQr((q) => (q === i.id ? null : i.id))}
                    >
                      <QrIcon size={17} />
                    </IconButton>
                    <IconButton label="Copy link" size="sm" onClick={() => onCopy(i.url)}>
                      <Copy size={17} />
                    </IconButton>
                    <IconButton
                      label="Remove link"
                      size="sm"
                      variant="danger-ghost"
                      disabled={busy === `rm:${i.id}`}
                      onClick={() => setAsking(i.id)}
                    >
                      <Trash size={17} />
                    </IconButton>
                  </>
                )}
                {qr === i.id && (
                  <div className="flex w-full flex-col items-center gap-2 pt-2 pb-1">
                    <QrCode text={i.url} size={200} label="QR code for this guest link" />
                    <p className="m-0 text-center text-[13.5px] text-text-2">
                      Scan it with a phone’s camera: the phone becomes a camera in this scene.
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            const name = guestLabel.trim() || defaultLabel
            setGuestLabel('')
            onMake(name)
          }}
        >
          <Input
            value={guestLabel}
            onChange={(e) => setGuestLabel(e.target.value)}
            maxLength={40}
            aria-label="Guest name"
            placeholder={defaultLabel}
            className="h-9 max-w-[14rem] flex-1"
          />
          <Button
            type="submit"
            variant={invites.length === 0 ? 'primary' : 'secondary'}
            icon={<Plus size={17} />}
            busy={busy === 'make'}
          >
            New guest link
          </Button>
        </form>
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="m-0 text-[16px] font-bold text-text">Here now</h3>
          {(() => {
            const bentoIds = bentoCandidateIds(
              items,
              guests.map((g) => g.source),
            )
            if (bentoIds.length < 2 || !onArrangeBento) return null
            return (
              <Button
                size="sm"
                variant="secondary"
                icon={<GridFour size={15} />}
                busy={busy === 'bento'}
                onClick={() => onArrangeBento(bentoIds)}
              >
                Arrange bento grid
              </Button>
            )
          })()}
        </div>
        {guests.length === 0 ? (
          <p className="m-0 text-text-2">Nobody yet. Guests appear here as they join.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {guests.map((g) => {
              const item = items.find((i) => !i.group && i.name === g.source)
              return (
                <li
                  key={g.source}
                  className="flex flex-wrap items-center gap-2 rounded-control border border-line bg-surface-2 py-1.5 pr-1.5 pl-3"
                >
                  <span className="min-w-0 flex-1 truncate font-semibold text-text" title={g.name}>
                    {g.name}
                  </span>
                  {item && (
                    <span
                      className={
                        item.visible
                          ? 'text-[12.5px] font-semibold text-ok'
                          : 'text-[12.5px] font-semibold text-text-2'
                      }
                    >
                      {item.visible ? 'On air' : 'Backstage'}
                    </span>
                  )}
                  <span
                    className={g.connected ? 'text-[13.5px] text-ok' : 'text-[13.5px] text-text-3'}
                  >
                    {g.connected ? (g.video ? 'Connected' : 'No picture yet') : 'Connecting'}
                  </span>
                  {item && onToggleVisible && (
                    <Button
                      size="sm"
                      variant={item.visible ? 'secondary' : 'primary'}
                      busy={busy === `vis:${item.id}`}
                      onClick={() => onToggleVisible(item)}
                    >
                      {item.visible ? 'Backstage' : 'Show on air'}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="danger-ghost"
                    icon={<PhoneDisconnect size={16} />}
                    busy={busy === `bye:${g.source}`}
                    onClick={() => onHangUp(g.source)}
                  >
                    Hang up
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
