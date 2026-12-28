// Sponsor Desk in the Studio bar (`docs/plan/CREATOR-PAGE.md`): PC-only and free.
// Never rendered on cloud dashboards or remote phones/mods.

import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react'
import { ArrowLeft, DownloadSimple, ImageSquare, Plus, Tag, Trash } from '@phosphor-icons/react'
import {
  SPONSOR_IMAGE_TYPES,
  SPONSOR_LABELS,
  SPONSOR_LABEL_NAMES,
  SPONSOR_LANGUAGES,
  SPONSOR_LANGUAGE_NAMES,
  SPONSOR_LIMITS,
  SPONSOR_POSITIONS,
  SPONSOR_POSITION_NAMES,
  SPONSOR_SIZES,
  SPONSOR_SIZE_NAMES,
  describeError,
  formatSponsorReportSeconds,
  sponsorDisclosureText,
  sponsorImageProblem,
  sponsorProblem,
  sponsorsApi,
  type Sponsor,
  type SponsorInput,
  type SponsorLabel,
  type SponsorLanguage,
  type SponsorPosition,
  type SponsorReport,
  type SponsorSize,
  type SponsorWaiting,
  type SponsorsView,
} from '@ferrocast/api'
import {
  Badge,
  Button,
  Dialog,
  Field,
  Input,
  Segmented,
  Select,
  Skeleton,
  Switch,
  cx,
  toast,
} from '@ferrocast/ui'
import { LoadError } from '../../Panel'
import { isCloud } from '../../../lib/boot'
import { useClient } from '../../../lib/hooks'
import { useLive } from '../../../lib/store'
import { isStreamingLive } from '../../../lib/stream-report-prompt'
import { saveBlob } from '../common'
import './sponsors.css'

type DeskTab = 'sponsors' | 'reports'
/** The app writes a showing or a finished stream down just after it says so. */
const REPORTS_SETTLE_MS = 1500

type MobilePane = 'list' | 'edit'

/** Why a sponsor that is due isn't on yet. Not being live needs no words. */
const WAITING_LABELS: Record<Exclude<SponsorWaiting, 'offline'>, string> = {
  alert: 'Waiting for an alert',
  oops: 'Waiting for Oops',
  brb: 'Waiting for Be right back',
}

const DEFAULT_DRAFT: SponsorInput = {
  name: '',
  label: 'sponsored',
  language: 'en',
  position: 'bottom_right',
  size: 'medium',
  every_min: 30,
  show_s: 15,
  enabled: true,
}

/** The largest picture per size, in pixels of a 1920 x 1080 stream (`ferrocore/src/sponsor.rs`). */
const PICTURE_BOX: Record<SponsorSize, [width: number, height: number]> = {
  small: [340, 190],
  medium: [460, 260],
  large: [620, 350],
}

function toDraft(sp: Sponsor): SponsorInput {
  return {
    name: sp.name,
    label: sp.label,
    language: sp.language,
    position: sp.position,
    size: sp.size,
    every_min: sp.every_min,
    show_s: sp.show_s,
    enabled: sp.enabled,
  }
}

function formatReportDate(ms: number): string {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(ms))
}

function formatReportEnd(startedAt: number, endedAt: number | null): string {
  if (endedAt === null) return 'Live'
  const s = new Date(startedAt)
  const e = new Date(endedAt)
  if (
    s.getFullYear() === e.getFullYear() &&
    s.getMonth() === e.getMonth() &&
    s.getDate() === e.getDate()
  ) {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(e)
  }
  return formatReportDate(endedAt)
}

function useSponsorPreviewUrl(
  sponsorId: string | null,
  imageVersion: number,
  hasImage: boolean,
  localFile: File | null,
): string | null {
  const client = useClient()
  const [entry, setEntry] = useState<{ key: string; file: File | null; url: string } | null>(null)
  const activeKey = localFile
    ? 'local'
    : sponsorId && hasImage
      ? `${sponsorId}:${imageVersion}`
      : null

  useEffect(() => {
    let active = true
    let objectUrl: string | null = null
    const canBlobUrl = typeof URL.createObjectURL === 'function'

    if (localFile) {
      if (canBlobUrl) {
        objectUrl = URL.createObjectURL(localFile)
        setEntry({ key: 'local', file: localFile, url: objectUrl })
      } else {
        setEntry(null)
      }
      return () => {
        if (objectUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl)
      }
    }

    if (!sponsorId || !hasImage) {
      setEntry(null)
      return undefined
    }

    const requestKey = `${sponsorId}:${imageVersion}`
    sponsorsApi(client)
      .getImage(sponsorId, imageVersion)
      .then((blob) => {
        if (!active || !canBlobUrl) {
          if (active) setEntry(null)
          return
        }
        objectUrl = URL.createObjectURL(blob)
        setEntry({ key: requestKey, file: null, url: objectUrl })
      })
      .catch(() => {
        if (active) setEntry(null)
      })

    return () => {
      active = false
      if (objectUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl)
    }
  }, [client, sponsorId, imageVersion, hasImage, localFile])

  if (!entry || !activeKey) return null
  if (localFile) return entry.file === localFile ? entry.url : null
  return entry.file === null && entry.key === activeKey ? entry.url : null
}

export function SponsorDesk({
  className,
  tight,
}: {
  className?: string
  /** Live with Oops beside it: the word gives its room to the LIVE button. */
  tight?: boolean
}) {
  const conn = useLive((s) => s.conn)
  const remote = useLive((s) => s.remote)
  const liveView = useLive((s) => s.sponsors)
  const here = !remote && !isCloud(conn)
  const [open, setOpen] = useState(false)

  if (!here) return null

  const showingSponsor =
    liveView?.showing && liveView.sponsors.find((sp) => sp.id === liveView.showing?.id)
  const buttonLabel = showingSponsor ? `Sponsors: ${showingSponsor.name}` : 'Sponsors'

  return (
    <>
      <button
        type="button"
        aria-label={buttonLabel}
        title={buttonLabel}
        className={cx(className, 'flex! w-auto! items-center gap-1.5 px-2')}
        onClick={() => setOpen(true)}
      >
        <Tag size={15} weight={showingSponsor ? 'fill' : 'regular'} aria-hidden="true" />
        <span
          className={cx(
            'text-[12.5px] font-medium',
            tight && 'hidden lg:inline xl:hidden 2xl:inline',
          )}
        >
          Sponsors
        </span>
        {showingSponsor && (
          <span className="max-w-[84px] truncate text-[12px] font-semibold text-accent-text">
            {showingSponsor.name}
          </span>
        )}
      </button>

      <Dialog open={open} onClose={() => setOpen(false)} title="Sponsors" size="wide" sheetOnMobile>
        {open && <SponsorDeskBody />}
      </Dialog>
    </>
  )
}

/** The stream with the sponsor on it, at the size and place it is drawn there. */
function SponsorPreview({
  url,
  name,
  label,
  position,
  size,
}: {
  url: string | null
  name: string
  label: string
  position: SponsorPosition
  size: SponsorSize
}) {
  const [natural, setNatural] = useState<{ url: string; w: number; h: number } | null>(null)
  const [maxW, maxH] = PICTURE_BOX[size]
  // Until the picture is read, its box: nothing jumps when it comes.
  const known = natural && natural.url === url && natural.w > 0 && natural.h > 0 ? natural : null
  const fit = known ? Math.min(maxW / known.w, maxH / known.h, 4) : 0
  const box = known ? [known.w * fit, known.h * fit] : [maxW, maxH]
  const px = (n: number) => `calc(${Math.round(n)} * var(--fc-stream-px))`
  return (
    <div className="fc-sponsor-stage rounded-lg border border-line bg-bg">
      <div className="fc-sponsor-card" data-corner={position}>
        {url ? (
          <img
            src={url}
            alt={name || 'Sponsor picture'}
            style={{ width: px(box[0]!), height: px(box[1]!), opacity: known ? 1 : 0 }}
            onLoad={(e) =>
              setNatural({ url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
            }
          />
        ) : (
          <div
            className="grid place-items-center text-white/60"
            style={{ width: px(box[0]!), height: px(box[1]!) }}
          >
            <ImageSquare size={20} aria-hidden="true" />
          </div>
        )}
        <span data-testid="sponsor-disclosure-label">{label}</span>
      </div>
    </div>
  )
}

/** The sponsor's own picture in the list. */
function SponsorThumb({ sponsor }: { sponsor: Sponsor }) {
  const url = useSponsorPreviewUrl(sponsor.id, sponsor.image_version, sponsor.has_image, null)
  return (
    <span className="grid h-8 w-10 shrink-0 place-items-center overflow-hidden rounded bg-bg text-text-3">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-contain" />
      ) : (
        <ImageSquare size={15} aria-hidden="true" />
      )}
    </span>
  )
}

function SponsorDeskBody() {
  const client = useClient()
  const storeView = useLive((s) => s.sponsors)
  const framesNow = useLive((s) => s.sponsorsFrames)
  const setSponsors = useLive((s) => s.setSponsors)
  const streaming = useLive(isStreamingLive)

  const [tab, setTab] = useState<DeskTab>('sponsors')
  const [reports, setReports] = useState<SponsorReport[]>([])
  const [loading, setLoading] = useState(!storeView)
  const [loadError, setLoadError] = useState<unknown>(null)
  const [reportsError, setReportsError] = useState<unknown>(null)
  const [actionError, setActionError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [selectedId, setSelectedId] = useState<string | 'new' | null>(null)
  const [mobilePane, setMobilePane] = useState<MobilePane>('list')
  const [draft, setDraft] = useState<SponsorInput>(DEFAULT_DRAFT)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileInputId = useId()
  const framesRef = useRef(framesNow)
  framesRef.current = framesNow
  const syncedIdRef = useRef<string | null>(null)
  const reportsTurnRef = useRef(0)

  const view: SponsorsView | null = storeView

  // On its own: sponsors stay usable when only the reports fail, and never rejects.
  const loadReports = useCallback(async () => {
    const turn = ++reportsTurnRef.current
    try {
      const next = await sponsorsApi(client).reports()
      if (turn !== reportsTurnRef.current) return
      setReports(next)
      setReportsError(null)
    } catch (e) {
      if (turn === reportsTurnRef.current) setReportsError(e)
    }
  }, [client])

  const loadAll = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    const startFrame = framesRef.current
    try {
      const [nextView] = await Promise.all([sponsorsApi(client).list(), loadReports()])
      setSponsors(nextView, startFrame)
      setSelectedId((prev) => {
        if (prev === 'new') return 'new'
        if (prev && nextView.sponsors.some((s) => s.id === prev)) return prev
        return nextView.sponsors[0]?.id ?? null
      })
    } catch (e) {
      setLoadError(e)
    } finally {
      setLoading(false)
    }
  }, [client, setSponsors, loadReports])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  // A showing or a stream that starts or ends changes the reports. The app writes them down first.
  const showingKey = view?.showing ? `${view.showing.id} ${view.showing.since}` : ''
  const changeKey = `${showingKey}|${streaming}`
  const seenChangeRef = useRef(changeKey)
  useEffect(() => {
    if (seenChangeRef.current === changeKey) return
    const timer = window.setTimeout(() => {
      seenChangeRef.current = changeKey
      void loadReports()
    }, REPORTS_SETTLE_MS)
    return () => window.clearTimeout(timer)
  }, [changeKey, loadReports])

  const selectedSponsor = useMemo(() => {
    if (!view || !selectedId || selectedId === 'new') return null
    return view.sponsors.find((s) => s.id === selectedId) ?? null
  }, [view, selectedId])

  useEffect(() => {
    if (selectedSponsor && syncedIdRef.current !== selectedSponsor.id) {
      syncedIdRef.current = selectedSponsor.id
      setDraft(toDraft(selectedSponsor))
      setPendingFile(null)
      setConfirmRemoveId(null)
      setActionError(null)
    }
  }, [selectedSponsor])

  const selectSponsor = (id: string) => {
    const sp = view?.sponsors.find((s) => s.id === id)
    if (!sp) return
    syncedIdRef.current = id
    setSelectedId(id)
    setDraft(toDraft(sp))
    setPendingFile(null)
    setConfirmRemoveId(null)
    setActionError(null)
    setMobilePane('edit')
  }

  const startNew = () => {
    syncedIdRef.current = 'new'
    setSelectedId('new')
    setDraft(DEFAULT_DRAFT)
    setPendingFile(null)
    setConfirmRemoveId(null)
    setActionError(null)
    setMobilePane('edit')
  }

  const refreshView = useCallback(async () => {
    const startFrame = framesRef.current
    const [nextView] = await Promise.all([sponsorsApi(client).list(), loadReports()])
    setSponsors(nextView, startFrame)
    return nextView
  }, [client, setSponsors, loadReports])

  const handleSave = async (e: FormEvent) => {
    e.preventDefault()
    setActionError(null)
    const problem = sponsorProblem(draft)
    if (problem) {
      setActionError(problem.message)
      return
    }
    setBusy(true)
    try {
      const api = sponsorsApi(client)
      let saved: Sponsor
      if (selectedId === 'new') {
        saved = await api.create(draft)
        syncedIdRef.current = saved.id
        setSelectedId(saved.id)
        // The app's own message may have brought it already.
        const now = useLive.getState().sponsors ?? {
          sponsors: [],
          showing: null,
          waiting: null,
          due: null,
        }
        if (!now.sponsors.some((s) => s.id === saved.id)) {
          setSponsors({ ...now, sponsors: [...now.sponsors, saved] })
        }
        if (pendingFile) {
          saved = await api.uploadImage(saved.id, pendingFile)
        }
        toast({ tone: 'ok', message: `${saved.name} added.` })
      } else if (selectedSponsor) {
        saved = await api.update(selectedSponsor.id, draft)
        if (pendingFile) {
          saved = await api.uploadImage(saved.id, pendingFile)
        }
        toast({ tone: 'ok', message: `${saved.name} saved.` })
      } else {
        return
      }
      setPendingFile(null)
      await refreshView()
      syncedIdRef.current = saved.id
      setSelectedId(saved.id)
      setDraft(toDraft(saved))
    } catch (err) {
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const handleFilePick = async (file: File | null) => {
    if (!file) return
    setActionError(null)
    const problem = sponsorImageProblem({ type: file.type, size: file.size })
    if (problem) {
      setActionError(problem)
      return
    }
    if (selectedId === 'new' || !selectedSponsor) {
      setPendingFile(file)
      return
    }
    setBusy(true)
    try {
      await sponsorsApi(client).uploadImage(selectedSponsor.id, file)
      setPendingFile(null)
      await refreshView()
      toast({ tone: 'ok', message: 'Picture uploaded.' })
    } catch (err) {
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const handleShowNow = async (id: string) => {
    setActionError(null)
    setBusy(true)
    try {
      const startFrame = useLive.getState().sponsorsFrames
      setSponsors(await sponsorsApi(client).showNow(id), startFrame)
    } catch (err) {
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const handleHide = async () => {
    setActionError(null)
    setBusy(true)
    try {
      const startFrame = useLive.getState().sponsorsFrames
      setSponsors(await sponsorsApi(client).hide(), startFrame)
      const nextReports = await sponsorsApi(client).reports()
      setReports(nextReports)
    } catch (err) {
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const handleRemove = async (id: string) => {
    setActionError(null)
    setBusy(true)
    try {
      await sponsorsApi(client).remove(id)
      setConfirmRemoveId(null)
      const next = await refreshView()
      const firstId = next.sponsors[0]?.id ?? null
      syncedIdRef.current = null
      setSelectedId(firstId)
      setMobilePane('list')
      toast({ tone: 'ok', message: 'Sponsor removed.' })
    } catch (err) {
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const handleDownloadReport = async (r: SponsorReport) => {
    setActionError(null)
    setBusy(true)
    try {
      const blob = await sponsorsApi(client).downloadReport(r.session_id, r.sponsor_id)
      const safe = `${r.sponsor}-${r.session_id}`.replace(/[^a-zA-Z0-9._-]+/g, '-')
      saveBlob(blob, `sponsor-report-${safe}.html`)
      toast({ tone: 'ok', message: 'Report downloaded.' })
    } catch (err) {
      setActionError(describeError(err).message)
    } finally {
      setBusy(false)
    }
  }

  const previewUrl = useSponsorPreviewUrl(
    selectedSponsor?.id ?? null,
    selectedSponsor?.image_version ?? 0,
    selectedSponsor?.has_image ?? false,
    pendingFile,
  )

  if (loading && !view) {
    return (
      <div className="min-h-[440px] space-y-3" data-testid="sponsors-loading">
        <Skeleton className="h-9 w-52" />
        <div className="grid gap-3 md:grid-cols-[240px_minmax(0,1fr)]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    )
  }

  if (loadError && !view) {
    return (
      <div className="flex min-h-[440px] items-center justify-center">
        <LoadError error={loadError} onRetry={() => void loadAll()} />
      </div>
    )
  }

  const sponsors = view?.sponsors ?? []
  const showingId = view?.showing?.id ?? null
  const activeShowing = showingId ? sponsors.find((s) => s.id === showingId) : null
  const dueSponsor = view?.due ? sponsors.find((s) => s.id === view.due?.id) : null
  const canShowEdit = selectedId === 'new' || selectedSponsor !== null
  const isManual = draft.every_min === null
  const disclosureText = sponsorDisclosureText(draft.language, draft.label)

  return (
    <div className="flex min-h-[440px] flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2.5">
        <Segmented
          label="Sponsor Desk section"
          value={tab}
          onChange={(next) => {
            setTab(next)
            setActionError(null)
          }}
          size="sm"
          options={[
            { value: 'sponsors', label: 'Sponsors' },
            { value: 'reports', label: 'Reports' },
          ]}
        />

        <div
          className="flex flex-wrap items-center gap-2 text-[12.5px]"
          role="status"
          aria-live="polite"
        >
          {activeShowing ? (
            <>
              <span className="font-semibold text-accent-text">{activeShowing.name}</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleHide()}>
                Hide
              </Button>
            </>
          ) : view?.waiting && view.waiting !== 'offline' ? (
            <Badge tone="warn">{WAITING_LABELS[view.waiting]}</Badge>
          ) : dueSponsor ? (
            <span className="tabular-nums text-text-3">Next: {dueSponsor.name}</span>
          ) : null}
        </div>
      </div>

      {loadError ? <LoadError error={loadError} onRetry={() => void loadAll()} /> : null}
      {tab === 'reports' && reportsError && reports.length > 0 ? (
        <LoadError error={reportsError} onRetry={() => void loadReports()} />
      ) : null}

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger"
        >
          {actionError}
        </div>
      )}

      {tab === 'sponsors' ? (
        <div className="grid min-h-[380px] flex-1 gap-4 md:grid-cols-[248px_minmax(0,1fr)]">
          {/* Sponsor list */}
          <div
            className={cx(
              'flex flex-col gap-2 md:border-r md:border-line md:pr-3',
              mobilePane === 'edit' && canShowEdit ? 'hidden md:flex' : 'flex',
            )}
          >
            {sponsors.length > 0 && (
              <Button
                size="sm"
                variant="outline"
                icon={<Plus size={14} weight="bold" aria-hidden="true" />}
                disabled={busy || sponsors.length >= SPONSOR_LIMITS.maxSponsors}
                onClick={startNew}
              >
                {sponsors.length >= SPONSOR_LIMITS.maxSponsors
                  ? `${SPONSOR_LIMITS.maxSponsors} sponsors is the limit`
                  : 'Add sponsor'}
              </Button>
            )}

            {sponsors.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line p-6 text-center">
                <p className="m-0 text-[13.5px] font-medium text-text-2">No sponsors</p>
                <Button size="sm" variant="primary" onClick={startNew}>
                  Add sponsor
                </Button>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 overflow-y-auto" role="list">
                {sponsors.map((sp) => {
                  const selected = selectedId === sp.id
                  const isShowing = showingId === sp.id
                  return (
                    <div
                      key={sp.id}
                      role="listitem"
                      className={cx(
                        'fc-sponsor-fade flex items-center gap-1.5 rounded-lg border p-1 transition-colors',
                        selected
                          ? 'border-line-strong bg-surface-2'
                          : 'border-line bg-surface hover:bg-surface-2/60',
                      )}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        aria-current={selected ? 'true' : undefined}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
                        onClick={() => selectSponsor(sp.id)}
                      >
                        <SponsorThumb sponsor={sp} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-medium text-text">
                            {sp.name}
                          </span>
                          <span className="flex flex-wrap items-center gap-1.5 text-[12px] tabular-nums text-text-3">
                            <span>
                              {sp.every_min === null ? 'Manual' : `Every ${sp.every_min} min`}
                            </span>
                            {!sp.has_image && <Badge tone="warn">No picture</Badge>}
                          </span>
                        </span>
                      </button>

                      {isShowing ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void handleHide()}
                        >
                          Hide
                        </Button>
                      ) : (
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={busy || !sp.has_image}
                          onClick={() => void handleShowNow(sp.id)}
                        >
                          Show now
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* Detail & preview editor */}
          <div
            className={cx(
              'min-w-0',
              mobilePane === 'list' && canShowEdit ? 'hidden md:block' : 'block',
            )}
          >
            {canShowEdit ? (
              <form
                key={selectedId ?? 'new'}
                onSubmit={(e) => void handleSave(e)}
                className="fc-sponsor-enter"
              >
                <fieldset disabled={busy} className="m-0 flex flex-col gap-3 border-0 p-0">
                  <div className="flex items-center justify-between gap-2 md:hidden">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      icon={<ArrowLeft size={14} aria-hidden="true" />}
                      onClick={() => setMobilePane('list')}
                    >
                      Back
                    </Button>
                    <span className="truncate text-[13px] font-semibold text-text">
                      {selectedId === 'new' ? 'New sponsor' : selectedSponsor?.name}
                    </span>
                  </div>

                  <div className="grid items-start gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-4">
                    <SponsorPreview
                      url={previewUrl}
                      name={draft.name}
                      label={disclosureText}
                      position={draft.position}
                      size={draft.size}
                    />
                    <div className="flex flex-col items-start gap-3">
                      <Field label="Name" className="w-full">
                        {(props) => (
                          <Input
                            {...props}
                            maxLength={SPONSOR_LIMITS.nameMax}
                            value={draft.name}
                            onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                            placeholder="Northbeam Audio"
                          />
                        )}
                      </Field>
                      <input
                        id={fileInputId}
                        ref={fileInputRef}
                        type="file"
                        accept={SPONSOR_IMAGE_TYPES.join(',')}
                        aria-label="Sponsor picture"
                        className="sr-only"
                        tabIndex={-1}
                        onChange={(ev) => {
                          const file = ev.target.files?.[0] ?? null
                          ev.target.value = ''
                          void handleFilePick(file)
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() => fileInputRef.current?.click()}
                      >
                        {previewUrl ? 'Replace picture' : 'Choose picture'}
                      </Button>
                      <Switch
                        checked={draft.enabled}
                        label="Enabled"
                        onChange={(enabled) => setDraft((d) => ({ ...d, enabled }))}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <Field label="Label">
                      {(props) => (
                        <Select
                          {...props}
                          value={draft.label}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, label: e.target.value as SponsorLabel }))
                          }
                        >
                          {SPONSOR_LABELS.map((l) => (
                            <option key={l} value={l}>
                              {SPONSOR_LABEL_NAMES[l]}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>

                    <Field label="Language">
                      {(props) => (
                        <Select
                          {...props}
                          value={draft.language}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, language: e.target.value as SponsorLanguage }))
                          }
                        >
                          {SPONSOR_LANGUAGES.map((lang) => (
                            <option key={lang} value={lang}>
                              {SPONSOR_LANGUAGE_NAMES[lang]}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>

                    <Field label="Position">
                      {(props) => (
                        <Select
                          {...props}
                          value={draft.position}
                          onChange={(e) =>
                            setDraft((d) => ({
                              ...d,
                              position: e.target.value as SponsorPosition,
                            }))
                          }
                        >
                          {SPONSOR_POSITIONS.map((pos) => (
                            <option key={pos} value={pos}>
                              {SPONSOR_POSITION_NAMES[pos]}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>

                    <Field label="Size">
                      {(props) => (
                        <Select
                          {...props}
                          value={draft.size}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, size: e.target.value as SponsorSize }))
                          }
                        >
                          {SPONSOR_SIZES.map((sz) => (
                            <option key={sz} value={sz}>
                              {SPONSOR_SIZE_NAMES[sz]}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex flex-col gap-1.5">
                      <span className="text-[14.5px] font-semibold text-text">Schedule</span>
                      <Segmented
                        label="Schedule"
                        value={isManual ? 'manual' : 'timer'}
                        size="sm"
                        onChange={(mode) =>
                          setDraft((d) => ({
                            ...d,
                            every_min: mode === 'manual' ? null : (d.every_min ?? 30),
                          }))
                        }
                        options={[
                          { value: 'timer', label: 'Timer' },
                          { value: 'manual', label: 'Manual' },
                        ]}
                      />
                    </div>

                    {!isManual && (
                      <Field label="Every (min)" className="w-28">
                        {(props) => (
                          <Input
                            {...props}
                            type="number"
                            min={SPONSOR_LIMITS.everyMinMin}
                            max={SPONSOR_LIMITS.everyMinMax}
                            className="tabular-nums"
                            value={draft.every_min ?? 30}
                            onChange={(e) =>
                              setDraft((d) => ({
                                ...d,
                                every_min: Number(e.target.value || 0),
                              }))
                            }
                          />
                        )}
                      </Field>
                    )}

                    <Field label="For (sec)" className="w-28">
                      {(props) => (
                        <Input
                          {...props}
                          type="number"
                          min={SPONSOR_LIMITS.showSMin}
                          max={SPONSOR_LIMITS.showSMax}
                          className="tabular-nums"
                          value={draft.show_s}
                          onChange={(e) =>
                            setDraft((d) => ({ ...d, show_s: Number(e.target.value || 0) }))
                          }
                        />
                      )}
                    </Field>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="submit" variant="primary" size="sm" busy={busy}>
                        Save
                      </Button>
                      {selectedSponsor &&
                        (showingId === selectedSponsor.id ? (
                          <Button
                            type="button"
                            size="sm"
                            className="md:hidden"
                            variant="outline"
                            disabled={busy}
                            onClick={() => void handleHide()}
                          >
                            Hide
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            className="md:hidden"
                            variant="secondary"
                            disabled={busy || !selectedSponsor.has_image}
                            onClick={() => void handleShowNow(selectedSponsor.id)}
                          >
                            Show now
                          </Button>
                        ))}
                    </div>

                    {selectedSponsor &&
                      (confirmRemoveId === selectedSponsor.id ? (
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() => void handleRemove(selectedSponsor.id)}
                          >
                            Confirm remove
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => setConfirmRemoveId(null)}
                          >
                            Cancel
                          </Button>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="danger-ghost"
                          icon={<Trash size={14} aria-hidden="true" />}
                          disabled={busy}
                          onClick={() => setConfirmRemoveId(selectedSponsor.id)}
                        >
                          Remove
                        </Button>
                      ))}
                  </div>
                </fieldset>
              </form>
            ) : (
              <div className="flex h-full min-h-[320px] items-center justify-center rounded-lg border border-dashed border-line p-6 text-[13.5px] text-text-3">
                Select or add a sponsor
              </div>
            )}
          </div>
        </div>
      ) : reports.length === 0 ? (
        reportsError ? (
          <LoadError error={reportsError} onRetry={() => void loadReports()} />
        ) : (
          <div className="flex min-h-[380px] items-center justify-center rounded-lg border border-dashed border-line p-6 text-[13.5px] text-text-2">
            No reports
          </div>
        )
      ) : (
        <div className="flex min-h-[380px] flex-col gap-1.5 overflow-y-auto" role="list">
          {reports.map((r) => {
            const incomplete = r.shown < r.planned
            return (
              <button
                key={`${r.session_id}-${r.sponsor_id}`}
                type="button"
                disabled={busy}
                className="fc-sponsor-fade flex w-full items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
                onClick={() => void handleDownloadReport(r)}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-[14px] font-semibold text-text">
                      {r.sponsor}
                    </span>
                    {incomplete && <Badge tone="warn">Fewer shown</Badge>}
                  </div>
                  <div className="mt-0.5 flex flex-wrap gap-3 text-[12px] tabular-nums text-text-3">
                    <span>
                      {formatReportDate(r.started_at)} to{' '}
                      {formatReportEnd(r.started_at, r.ended_at)}
                    </span>
                    <span>
                      {incomplete
                        ? `Shown ${r.shown} of ${r.planned} planned times`
                        : `Shown ${r.shown} ${r.shown === 1 ? 'time' : 'times'}`}
                    </span>
                    <span>{formatSponsorReportSeconds(r.seconds)}</span>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1.5 text-[13px] font-medium text-accent-text">
                  <DownloadSimple size={15} aria-hidden="true" />
                  <span>Download</span>
                </span>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
