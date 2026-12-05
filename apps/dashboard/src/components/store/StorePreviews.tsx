// Visual previews for Store cards & detail inspection: uses the real Ferrocast renderers
// (`ScenePreview`, `WidgetPreview`, `DesignStage`, and p2e sandboxed alert `<iframe sandbox="allow-scripts">`).

import { useCallback, useMemo, useState, useSyncExternalStore } from 'react'
import { CaretLeft, CaretRight, LockKey, Play, Sparkle } from '@phosphor-icons/react'
import {
  previewAlert,
  storeApi,
  type Design,
  type RenderedAlert,
  type StoreItem,
} from '@ferrocast/api'
import { Badge, Button, Input } from '@ferrocast/ui'
import { AlertStage } from '../AlertStage'
import { DesignStage } from '../design/DesignStage'
import { ScenePreview, WidgetPreview } from '../design/previews'
import { useLive } from '../../lib/store'

export interface StorePicture {
  name: string
  url: string
}

/**
 * The item's own preview pictures (image assets with role `preview`), as URLs an `<img>` can
 * load from the engine (verified there). A video theme's media only exists after install, so a
 * live render of its design is a nearly empty scene: the pictures are what the card should show.
 * Empty when there is no connection yet, in demo mode, or when the item ships no preview picture.
 */
export function useStorePictures(item: StoreItem | null): StorePicture[] {
  const client = useLive((s) => s.conn?.client) ?? null
  // Demo mode's engine lives in the page: it answers `fetch`, but an `<img>` goes to the
  // network, where 127.0.0.1:47820 has no asset route. No picture is better than a failed request.
  const demo = useLive((s) => s.conn?.mode === 'demo')
  // `assetUrl` puts the session in the URL, so it is rebuilt when the client's session changes.
  const auth = client as {
    subscribeMediaAuth?: (fn: () => void) => () => void
    mediaAuthVersion?: number
  } | null
  const subscribe = useCallback(
    (fn: () => void) =>
      typeof auth?.subscribeMediaAuth === 'function' ? auth.subscribeMediaAuth(fn) : () => {},
    [auth],
  )
  const authVersion = useSyncExternalStore(
    subscribe,
    () => auth?.mediaAuthVersion ?? 0,
    () => 0,
  )
  const itemId = item?.id
  const assets = item?.assets
  return useMemo(() => {
    if (!client || !itemId) return []
    const pictures = (assets ?? []).filter(
      (a) => a.role === 'preview' && a.mime.startsWith('image/'),
    )
    // Demo: only a picture that carries its own `data:` image can show; any other goes nowhere.
    if (demo)
      return pictures
        .filter((a) => a.url.startsWith('data:image/'))
        .map((a) => ({ name: a.name, url: a.url }))
    const api = storeApi(client)
    return pictures.map((a) => ({ name: a.name, url: api.assetUrl(itemId, a.name) }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, demo, itemId, assets, authVersion])
}

function buildCustomAlertSample(item: StoreItem): RenderedAlert | null {
  const ca = item.preview.custom_alert
  if (!ca) return null
  return {
    alert_id: `store-preview-${item.id}`,
    event_id: `store-ev-${item.id}`,
    rule_id: 'store-preview',
    variation_id: item.id,
    kind: 'follow',
    platform: 'twitch',
    title: 'AriLive joined the squad!',
    body: 'Happy to catch the stream!',
    image: null,
    sound: null,
    volume: 0,
    duration_ms: 5000,
    layout: 'stack',
    css: ca.css,
    tts_text: null,
    tts_audio: null,
    test: true,
    custom: {
      html: ca.html,
      css: ca.css,
      fields: { ...ca.field_values },
      vars: { name: 'AriLive', message: 'Happy to catch the stream!', platform: 'twitch' },
    },
  }
}

/** A flat colour card from the pack's own palette, for what has nothing to draw (a plugin, a
 *  sandboxed custom alert) and no picture. */
export function StoreSwatch({ item }: { item: StoreItem }) {
  const [c0, c1, c2] = item.preview.palette
  return (
    <div
      className="relative flex h-full w-full flex-col justify-between p-3.5"
      style={{
        background: `radial-gradient(circle at 20% 20%, color-mix(in srgb, ${c1} 22%, ${c0}), ${c0} 75%)`,
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/60 px-2 py-0.5 font-mono text-[12px] font-semibold tracking-wide text-white/90 uppercase">
          {item.sandboxed ? (
            <LockKey size={12} aria-hidden="true" />
          ) : (
            <Sparkle size={12} aria-hidden="true" />
          )}
          {item.kind === 'plugin'
            ? `plugin · ${item.plugin_kind ?? 'effect'}`
            : item.package.format}
        </span>
        <span className="flex items-center gap-1" aria-hidden="true">
          {[c0, c1, c2].map((col, idx) => (
            <span
              key={idx}
              className="size-3 rounded-full border border-white/25"
              style={{ background: col }}
            />
          ))}
        </span>
      </div>
      <div className="space-y-1">
        <p
          className="truncate font-display text-[17px] font-extrabold text-white"
          title={item.preview.headline || item.title}
        >
          {item.preview.headline || item.title}
        </p>
        {item.preview.subline && (
          <p className="truncate text-[13px] text-white/80" title={item.preview.subline}>
            {item.preview.subline}
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * The picture on every card, in this order: the pack's own preview picture; else the design drawn
 * still (a scene, a widget or an alert at rest), which plays only while `playing` (the pointer or
 * keyboard is on its card); else the pack's colour swatch. A picture that fails to load is dropped,
 * so a card never shows a broken-image icon and never an empty dark box.
 */
export function CardThumb({
  item,
  design,
  playing = false,
}: {
  item: StoreItem | null
  design: Design | null
  playing?: boolean
}) {
  const pictures = useStorePictures(item)
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const picture = pictures.find((p) => !failed.has(p.url))
  const alert = useMemo(
    () =>
      design?.kind === 'alert'
        ? previewAlert(design, 'tip', { id: `thumb-${item?.id ?? design.id}` })
        : null,
    [design, item?.id],
  )
  const title = item?.title ?? design?.name ?? ''
  let kind: 'picture' | 'still' | 'swatch' = 'swatch'
  let inner: React.ReactNode = null
  if (picture) {
    kind = 'picture'
    inner = (
      <img
        key={picture.url}
        src={picture.url}
        alt={title}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed((prev) => new Set(prev).add(picture.url))}
        className="h-full w-full object-cover"
      />
    )
  } else if (design?.kind === 'theme' || design?.kind === 'scene') {
    kind = 'still'
    inner = <ScenePreview design={design} lazy live={playing} className="absolute inset-0" />
  } else if (design?.kind === 'widget') {
    kind = 'still'
    inner = <WidgetPreview design={design} lazy live={playing} className="absolute inset-0" />
  } else if (alert) {
    kind = 'still'
    inner = (
      <DesignStage
        alert={alert}
        loop={playing}
        className="rounded-none border-0"
        label={`${title} preview`}
      />
    )
  } else if (item) {
    inner = <StoreSwatch item={item} />
  }
  return (
    <div
      data-testid="card-thumb"
      data-thumb={kind}
      className="relative aspect-video w-full overflow-hidden bg-surface-2"
    >
      {inner}
    </div>
  )
}

/** Full interactive preview inside the Store Item detail view (supports live custom fields & replay). */
export function StoreDetailPreview({ item }: { item: StoreItem }) {
  const d = item.preview.design
  const ca = item.preview.custom_alert
  const [replay, setReplay] = useState(0)
  const pictures = useStorePictures(item)
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set())
  const [pickedUrl, setPickedUrl] = useState<string | null>(null)
  const [fieldOverrides, setFieldOverrides] = useState<Record<string, string | number | boolean>>(
    () => (ca ? { ...ca.field_values } : {}),
  )

  const designAlert = useMemo(() => {
    if (!d) return null
    if (d.kind === 'alert') return previewAlert(d, 'follow')
    return null
  }, [d])

  const customAlert = useMemo(() => {
    const base = buildCustomAlertSample(item)
    if (!base?.custom) return null
    return {
      ...base,
      custom: {
        ...base.custom,
        fields: { ...base.custom.fields, ...fieldOverrides },
      },
    }
  }, [item, fieldOverrides])

  if (d?.kind === 'alert' && designAlert) {
    return (
      <div className="space-y-2">
        <DesignStage
          alert={designAlert}
          scene="game"
          autoplay
          loop
          label={`${item.title} live alert preview`}
        />
      </div>
    )
  }

  // Alerts and sandboxed custom alerts keep their live preview (it works before install); the
  // rest show the pack's own pictures, since a video theme's media is not there until install.
  const shown = pictures.filter((p) => !failed.has(p.url))
  if (shown.length > 0 && !customAlert) {
    return (
      <PictureGallery
        title={item.title}
        pictures={shown}
        index={Math.max(
          0,
          shown.findIndex((p) => p.url === pickedUrl),
        )}
        onIndex={(i) => setPickedUrl(shown[i]?.url ?? null)}
        onFailed={(url) => setFailed((prev) => new Set(prev).add(url))}
      />
    )
  }

  if (d?.kind === 'theme' || d?.kind === 'scene') {
    return (
      <div className="overflow-hidden rounded-panel border border-line bg-surface-2">
        <ScenePreview design={d} live className="aspect-video w-full" />
      </div>
    )
  }

  if (d?.kind === 'widget') {
    return (
      <div className="overflow-hidden rounded-panel border border-line bg-surface-2">
        <WidgetPreview design={d} className="aspect-video w-full" />
      </div>
    )
  }

  if (customAlert && ca) {
    return (
      <div className="space-y-3">
        <div className="relative">
          <AlertStage
            alert={customAlert}
            theme="molten"
            replay={replay}
            controls={false}
            label={`${item.title} sandboxed preview`}
          />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <Badge tone="accent">
              <LockKey size={12} aria-hidden="true" />
              <span>
                Rendered in a sandboxed frame: no fetching, pictures only from approved hosts
              </span>
            </Badge>
            <Button size="sm" variant="secondary" onClick={() => setReplay((n) => n + 1)}>
              <Play size={14} weight="fill" aria-hidden="true" />
              Replay alert
            </Button>
          </div>
        </div>
        {ca.fields.length > 0 && (
          <div className="rounded-control border border-line bg-surface-2 p-3">
            <p className="mb-2 text-[12.5px] font-semibold uppercase tracking-wide text-text-3">
              Try custom fields before installing
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {ca.fields.map((f) => {
                const val = fieldOverrides[f.key] ?? f.default
                const Field = f.type === 'color' ? 'div' : 'label'
                return (
                  <Field
                    key={f.key}
                    role={f.type === 'color' ? 'group' : undefined}
                    aria-label={f.type === 'color' ? f.label : undefined}
                    className="flex flex-col gap-1 text-[13px] text-text-2"
                  >
                    <span className="font-medium">{f.label}</span>
                    {f.type === 'color' ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="color"
                          aria-label={f.label}
                          value={String(val)}
                          onChange={(e) =>
                            setFieldOverrides((prev) => ({ ...prev, [f.key]: e.target.value }))
                          }
                          className="h-8 w-10 cursor-pointer rounded border border-line bg-transparent p-0.5"
                        />
                        <Input
                          aria-label={`${f.label} value`}
                          value={String(val)}
                          onChange={(e) =>
                            setFieldOverrides((prev) => ({ ...prev, [f.key]: e.target.value }))
                          }
                          className="font-mono text-[12.5px]"
                        />
                      </div>
                    ) : (
                      <Input
                        value={String(val)}
                        onChange={(e) =>
                          setFieldOverrides((prev) => ({ ...prev, [f.key]: e.target.value }))
                        }
                      />
                    )}
                  </Field>
                )
              })}
            </div>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="aspect-video w-full overflow-hidden rounded-panel border border-line">
      <StoreSwatch item={item} />
    </div>
  )
}

/** The big preview picture with a small row of thumbnails (and prev/next) when there are several. */
function PictureGallery({
  title,
  pictures,
  index,
  onIndex,
  onFailed,
}: {
  title: string
  pictures: StorePicture[]
  index: number
  onIndex: (i: number) => void
  onFailed: (url: string) => void
}) {
  const current = pictures[index]!
  const many = pictures.length > 1
  const step = (by: number) => onIndex((index + by + pictures.length) % pictures.length)
  const navBtn =
    'absolute top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white hover:bg-black/85 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none'
  return (
    <div
      className="space-y-2"
      role="group"
      aria-roledescription="carousel"
      aria-label={`${title} preview pictures`}
      data-testid="store-detail-gallery"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-panel border border-line bg-surface-2">
        <img
          key={current.url}
          src={current.url}
          alt={many ? `${title}, picture ${index + 1} of ${pictures.length}` : title}
          decoding="async"
          draggable={false}
          onError={() => onFailed(current.url)}
          className="h-full w-full object-cover"
        />
        {many && (
          <>
            <button
              type="button"
              aria-label="Previous picture"
              onClick={() => step(-1)}
              className={`${navBtn} left-2`}
            >
              <CaretLeft size={18} weight="bold" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Next picture"
              onClick={() => step(1)}
              className={`${navBtn} right-2`}
            >
              <CaretRight size={18} weight="bold" aria-hidden="true" />
            </button>
          </>
        )}
      </div>
      {many && (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Preview pictures">
          {pictures.map((p, i) => (
            <li key={p.url} className="shrink-0">
              <button
                type="button"
                aria-label={`Show picture ${i + 1} of ${pictures.length}`}
                aria-pressed={i === index}
                onClick={() => onIndex(i)}
                className={`block w-24 overflow-hidden rounded-control border focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none ${
                  i === index
                    ? 'border-accent-line ring-2 ring-accent-line'
                    : 'border-line opacity-80 hover:opacity-100'
                }`}
              >
                <img
                  src={p.url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  onError={() => onFailed(p.url)}
                  className="aspect-video w-full object-cover"
                />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
