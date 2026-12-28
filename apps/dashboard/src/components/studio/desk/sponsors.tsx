// Sponsor Desk in the Studio bar (`docs/plan/CREATOR-PAGE.md`): PC-only and free.
// Never rendered on cloud dashboards or remote phones/mods.

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type RefObject,
} from 'react'
import { ArrowLeft, DownloadSimple, ImageSquare, Plus, Tag, Trash, X } from '@phosphor-icons/react'
import {
  SPONSOR_IMAGE_TYPES,
  SPONSOR_LABELS,
  SPONSOR_LABEL_NAMES,
  SPONSOR_LANGUAGES,
  SPONSOR_LANGUAGE_NAMES,
  SPONSOR_LIMITS,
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
  IconButton,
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
import type { Box } from './stage-edit'
import {
  activeGridCell,
  applyGridPlacement,
  cardBoxFromSponsor,
  clampSponsorBox,
  fallbackLegacyPlacement,
  isPresetSizeUntouched,
  placeFromBox,
} from './sponsor-place'
import { SponsorSaver, type SaveState } from './sponsor-saver'
import { SponsorStage } from './sponsor-stage'
import './sponsors.css'

type DeskTab = 'sponsors' | 'reports'
type MobilePane = 'list' | 'edit'

const REPORTS_SETTLE_MS = 1500
const TEXT_AUTOSAVE_DEBOUNCE_MS = 350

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
  place: null,
  every_min: 30,
  show_s: 15,
  enabled: true,
}

const GRID_CELLS: readonly { col: 0 | 1 | 2; row: 0 | 1 | 2; label: string }[] = [
  { col: 0, row: 0, label: 'Place top left' },
  { col: 1, row: 0, label: 'Place top center' },
  { col: 2, row: 0, label: 'Place top right' },
  { col: 0, row: 1, label: 'Place middle left' },
  { col: 1, row: 1, label: 'Place middle center' },
  { col: 2, row: 1, label: 'Place middle right' },
  { col: 0, row: 2, label: 'Place bottom left' },
  { col: 1, row: 2, label: 'Place bottom center' },
  { col: 2, row: 2, label: 'Place bottom right' },
]

function toDraft(sp: Sponsor): SponsorInput {
  return {
    name: sp.name,
    label: sp.label,
    language: sp.language,
    position: sp.position,
    size: sp.size,
    place: sp.place ?? null,
    every_min: sp.every_min,
    show_s: sp.show_s,
    enabled: sp.enabled,
  }
}

/** An older app knows nothing of `place`. */
function forServer(input: SponsorInput, supportsPlace: boolean): SponsorInput {
  if (supportsPlace) return input
  const { place: _omitted, ...rest } = input
  return rest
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
  const client = useClient()
  const setSponsors = useLive((s) => s.setSponsors)
  const serverSupportsPlaceRef = useRef(true)
  // Outlives the window, so edits made before and after closing it keep their order.
  const saver = useMemo(
    () =>
      new SponsorSaver(
        async (id, input) => {
          const problem = sponsorProblem(input)
          if (problem) throw new Error(problem.message)
          const saved = await sponsorsApi(client).update(
            id,
            forServer(input, serverSupportsPlaceRef.current),
          )
          serverSupportsPlaceRef.current = 'place' in saved
          const { sponsors: cur, sponsorsFrames } = useLive.getState()
          if (cur) {
            setSponsors(
              { ...cur, sponsors: cur.sponsors.map((sp) => (sp.id === id ? saved : sp)) },
              sponsorsFrames,
            )
          }
        },
        () => {},
      ),
    [client, setSponsors],
  )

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

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Sponsors"
        size="gallery"
        bare
        panelClassName="fc-sponsor-dialog"
        sheetOnMobile
      >
        {open && (
          <SponsorDeskBody
            saver={saver}
            serverSupportsPlaceRef={serverSupportsPlaceRef}
            onClose={() => setOpen(false)}
          />
        )}
      </Dialog>
    </>
  )
}

/** Half typed numbers stay in the box; leaving it brings the number inside its limits. */
function NumberInput({
  value,
  min,
  max,
  onValue,
  ...rest
}: Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'onBlur' | 'type'> & {
  value: number
  min: number
  max: number
  onValue: (n: number) => void
}) {
  const [text, setText] = useState<string | null>(null)
  return (
    <Input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text ?? String(value)}
      onChange={(e) => {
        const next = e.target.value
        setText(next)
        const n = Number(next)
        if (next !== '' && Number.isInteger(n) && n >= min && n <= max) onValue(n)
      }}
      onBlur={() => {
        if (text === null) return
        setText(null)
        const n = Math.round(Number(text))
        if (text !== '' && Number.isFinite(n)) {
          const inside = Math.max(min, Math.min(max, n))
          if (inside !== value) onValue(inside)
        }
      }}
    />
  )
}

/** The sponsor's own picture in the list. */
function SponsorThumb({ sponsor }: { sponsor: Sponsor }) {
  const url = useSponsorPreviewUrl(sponsor.id, sponsor.image_version, sponsor.has_image, null)
  return (
    <span className="grid h-8 w-10 shrink-0 place-items-center overflow-hidden rounded border border-line bg-stage text-text-3">
      {url ? (
        <img src={url} alt="" className="h-full w-full object-contain" />
      ) : (
        <ImageSquare size={15} aria-hidden="true" />
      )}
    </span>
  )
}

const sayNotSaved = (error: unknown) =>
  toast({ tone: 'error', message: describeError(error).message })

function SponsorDeskBody({
  saver,
  serverSupportsPlaceRef,
  onClose,
}: {
  saver: SponsorSaver
  serverSupportsPlaceRef: RefObject<boolean>
  onClose: () => void
}) {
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
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('saved')
  const [busy, setBusy] = useState(false)
  const [selectedId, setSelectedId] = useState<string | 'new' | null>(null)
  const [mobilePane, setMobilePane] = useState<MobilePane>('list')
  const [draft, setDraft] = useState<SponsorInput>(DEFAULT_DRAFT)
  const [pendingFile, setPendingFile] = useState<File | null>(null)
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null)
  const [imageAspect, setImageAspect] = useState(16 / 9)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const fileInputId = useId()
  const framesRef = useRef(framesNow)
  framesRef.current = framesNow
  const syncedIdRef = useRef<string | null>(null)
  const reportsTurnRef = useRef(0)
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  const draftRef = useRef(draft)
  draftRef.current = draft

  const view: SponsorsView | null = storeView

  // Track whether backend supports `Sponsor.place` (older app answers without the `place` key).
  useEffect(() => {
    if (!view || view.sponsors.length === 0) return
    serverSupportsPlaceRef.current = view.sponsors.some((s) => 'place' in s)
  }, [view, serverSupportsPlaceRef])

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

  const refreshView = useCallback(async () => {
    const startFrame = framesRef.current
    const [nextView] = await Promise.all([sponsorsApi(client).list(), loadReports()])
    setSponsors(nextView, startFrame)
    return nextView
  }, [client, setSponsors, loadReports])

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

  // Refresh reports shortly after a showing or stream transition settles.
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
      setSaveError(null)
      setSaveState('saved')
    }
  }, [selectedSponsor])

  useEffect(() => {
    saver.onState = (id, state, error) => {
      if (id === selectedIdRef.current) {
        setSaveState(state)
        setSaveError(error ? describeError(error).message : null)
      } else if (error) {
        sayNotSaved(error)
      }
    }
    return () => {
      // Closing the window right after an edit still saves it.
      saver.onState = (_id, _state, error) => {
        if (error) sayNotSaved(error)
      }
      saver.flushAll()
    }
  }, [saver])

  const updateExistingDraft = useCallback(
    (updater: (prev: SponsorInput) => SponsorInput, delayMs: number) => {
      setActionError(null)
      const next = updater(draftRef.current)
      draftRef.current = next
      setDraft(next)
      const id = selectedIdRef.current
      if (id && id !== 'new') void saver.save(id, next, delayMs)
    },
    [saver],
  )

  const selectSponsor = (id: string) => {
    const sp = view?.sponsors.find((s) => s.id === id)
    if (!sp) return
    saver.flushAll()
    syncedIdRef.current = id
    setSelectedId(id)
    setDraft(saver.latest(id) ?? toDraft(sp))
    setPendingFile(null)
    setConfirmRemoveId(null)
    setActionError(null)
    setSaveError(null)
    setSaveState('saved')
    setMobilePane('edit')
  }

  const startNew = () => {
    saver.flushAll()
    syncedIdRef.current = 'new'
    setSelectedId('new')
    setDraft(DEFAULT_DRAFT)
    setPendingFile(null)
    setConfirmRemoveId(null)
    setActionError(null)
    setSaveError(null)
    setSaveState('saved')
    setMobilePane('edit')
  }

  // Explicit Save creates a new sponsor, finishes a failed initial picture upload, or flushes edits.
  const handleSave = async (e?: FormEvent) => {
    e?.preventDefault()
    setActionError(null)
    const problem = sponsorProblem(draft)
    if (problem) {
      setActionError(problem.message)
      return
    }
    if (selectedSponsor && selectedId !== 'new') {
      const ok = await saver.save(selectedSponsor.id, draft)
      if (!ok || !pendingFile) return
      setBusy(true)
      try {
        const saved = await sponsorsApi(client).uploadImage(selectedSponsor.id, pendingFile)
        setPendingFile(null)
        await refreshView()
        toast({ tone: 'ok', message: `${saved.name} saved.` })
      } catch (err) {
        setActionError(describeError(err).message)
      } finally {
        setBusy(false)
      }
      return
    }
    setBusy(true)
    try {
      const api = sponsorsApi(client)
      let saved = await api.create(forServer(draft, serverSupportsPlaceRef.current))
      syncedIdRef.current = saved.id
      setSelectedId(saved.id)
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
      setPendingFile(null)
      await refreshView()
      syncedIdRef.current = saved.id
      setSelectedId(saved.id)
      setDraft(toDraft(saved))
      setSaveState('saved')
      toast({ tone: 'ok', message: `${saved.name} added.` })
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

  const handleToggleEnabled = (sp: Sponsor, nextEnabled: boolean) => {
    if (sp.id === selectedSponsor?.id) {
      updateExistingDraft((d) => ({ ...d, enabled: nextEnabled }), 0)
    } else {
      void saver.save(sp.id, { ...(saver.latest(sp.id) ?? toDraft(sp)), enabled: nextEnabled })
    }
  }

  const handleCommitBox = useCallback(
    (box: Box, reason: 'move' | 'resize' | 'nudge') => {
      const delay = reason === 'nudge' ? TEXT_AUTOSAVE_DEBOUNCE_MS : 0
      updateExistingDraft((d) => {
        if (!serverSupportsPlaceRef.current) {
          const legacy = fallbackLegacyPlacement(box)
          return { ...d, position: legacy.position, size: legacy.size, place: null }
        }
        return {
          ...d,
          position: fallbackLegacyPlacement(box).position,
          place: placeFromBox(box),
        }
      }, delay)
    },
    [updateExistingDraft, serverSupportsPlaceRef],
  )

  const handlePickGridCell = (col: 0 | 1 | 2, row: 0 | 1 | 2) => {
    updateExistingDraft((d) => {
      if (!serverSupportsPlaceRef.current) {
        const cornerPos =
          row === 0
            ? col === 0
              ? 'top_left'
              : 'top_right'
            : col === 0
              ? 'bottom_left'
              : 'bottom_right'
        return { ...d, position: cornerPos, place: null }
      }
      return { ...d, ...applyGridPlacement(col, row, d, imageAspect) }
    }, 0)
  }

  const handleResetPlacement = () => {
    updateExistingDraft((d) => ({ ...d, place: null }), 0)
  }

  const handleSizeChange = (size: SponsorSize) => {
    updateExistingDraft((d) => {
      if (!d.place || !serverSupportsPlaceRef.current) {
        return { ...d, size, place: null }
      }
      const preset = cardBoxFromSponsor({ ...d, size, place: null }, imageAspect)
      const at = cardBoxFromSponsor(d, imageAspect)
      const box = clampSponsorBox(
        { ...at, w: preset.w, h: preset.h },
        imageAspect,
        d.language,
        d.label,
      )
      return { ...d, size, place: placeFromBox(box) }
    }, 0)
  }

  const handleShowNow = async (id: string) => {
    setActionError(null)
    if (!(await saver.flush(id))) return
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
    setSaveError(null)
    setBusy(true)
    const edit = saver.latest(id)
    try {
      await saver.drop(id)
      await sponsorsApi(client).remove(id)
      setConfirmRemoveId(null)
      const next = await refreshView()
      const firstId = next.sponsors[0]?.id ?? null
      syncedIdRef.current = null
      setSelectedId(firstId)
      setSaveState('saved')
      setMobilePane('list')
      toast({ tone: 'ok', message: 'Sponsor removed.' })
    } catch (err) {
      // Still there: its last edit is saved after all.
      if (edit) void saver.save(id, edit)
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

  const headerEl = (
    <div data-testid="sponsors-header" className="fc-sp-hd">
      <h2 className="fc-sp-title">Sponsors</h2>
      {selectedId !== 'new' && selectedSponsor && tab === 'sponsors' && (
        <span data-testid="sponsors-saved-state" className="fc-sp-saved">
          {saveState === 'saving'
            ? 'Saving'
            : saveState === 'saved'
              ? 'Saved'
              : saveState === 'dirty'
                ? 'Unsaved'
                : 'Not saved'}
        </span>
      )}
      <div className="ml-auto flex items-center gap-2">
        {view?.waiting && view.waiting !== 'offline' && (
          <Badge tone="warn">{WAITING_LABELS[view.waiting]}</Badge>
        )}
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
        <IconButton label="Close" size="sm" onClick={onClose}>
          <X size={17} aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  )

  if (loading && !view) {
    return (
      <div className="fc-sp-win" data-testid="sponsors-loading">
        {headerEl}
        <div className="grid flex-1 gap-3 p-4 md:grid-cols-[240px_minmax(0,1fr)_260px]">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    )
  }

  if (loadError && !view) {
    return (
      <div className="fc-sp-win">
        {headerEl}
        <div className="flex flex-1 items-center justify-center p-6">
          <LoadError error={loadError} onRetry={() => void loadAll()} />
        </div>
      </div>
    )
  }

  const sponsors = view?.sponsors ?? []
  const showingId = view?.showing?.id ?? null
  const canShowEdit = selectedId === 'new' || selectedSponsor !== null
  const isManual = draft.every_min === null
  const disclosureText = sponsorDisclosureText(draft.language, draft.label)
  const effectiveBox = cardBoxFromSponsor(
    serverSupportsPlaceRef.current ? draft : { ...draft, place: null },
    imageAspect,
  )
  const customSize = serverSupportsPlaceRef.current && !isPresetSizeUntouched(draft, imageAspect)
  const activeCell = activeGridCell(
    serverSupportsPlaceRef.current ? draft : { ...draft, place: null },
    imageAspect,
  )

  return (
    <div className="fc-sp-win">
      {headerEl}

      {loadError ? (
        <div className="p-3">
          <LoadError error={loadError} onRetry={() => void loadAll()} />
        </div>
      ) : null}
      {tab === 'reports' && reportsError && reports.length > 0 ? (
        <div className="p-3">
          <LoadError error={reportsError} onRetry={() => void loadReports()} />
        </div>
      ) : null}

      {saveError && (
        <div data-testid="sponsors-save-error" role="alert" className="fc-sp-err-bar">
          <span>{saveError}</span>
          {selectedSponsor && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void saver.save(selectedSponsor.id, draft)}
            >
              Try again
            </Button>
          )}
        </div>
      )}

      {actionError && (
        <div role="alert" className="fc-sp-err-bar">
          <span>{actionError}</span>
        </div>
      )}

      {tab === 'sponsors' ? (
        <div className="fc-sp-bd">
          {/* Left column: Sponsors list */}
          <aside
            aria-label="Sponsors list"
            className={cx(
              'fc-sp-list-col',
              mobilePane === 'edit' && canShowEdit ? 'hidden md:flex' : 'flex',
            )}
          >
            {sponsors.length > 0 && (
              <div className="fc-sp-list-top">
                <Button
                  size="sm"
                  variant="outline"
                  className="w-full"
                  icon={<Plus size={14} weight="bold" aria-hidden="true" />}
                  disabled={busy || sponsors.length >= SPONSOR_LIMITS.maxSponsors}
                  onClick={startNew}
                >
                  {sponsors.length >= SPONSOR_LIMITS.maxSponsors
                    ? `${SPONSOR_LIMITS.maxSponsors} sponsors is the limit`
                    : 'Add sponsor'}
                </Button>
              </div>
            )}

            {sponsors.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                <p className="m-0 text-[13.5px] font-medium text-text-2">No sponsors</p>
                <Button size="sm" variant="primary" onClick={startNew}>
                  Add sponsor
                </Button>
              </div>
            ) : (
              <div className="fc-sp-list" role="list">
                {sponsors.map((sp) => {
                  const selected = selectedId === sp.id
                  const isShowing = showingId === sp.id
                  return (
                    <div
                      key={sp.id}
                      role="listitem"
                      className={cx('fc-sp-row fc-sponsor-fade', selected && 'is-selected')}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        aria-current={selected ? 'true' : undefined}
                        className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 py-1 text-left focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none disabled:opacity-60"
                        onClick={() => selectSponsor(sp.id)}
                      >
                        <SponsorThumb sponsor={sp} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-semibold text-text">
                            {sp.name}
                          </span>
                          <span className="flex flex-wrap items-center gap-1.5 text-[12px] tabular-nums text-text-3">
                            <span
                              className={isShowing ? 'font-semibold text-accent-text' : undefined}
                            >
                              {isShowing
                                ? 'On stream'
                                : sp.every_min === null
                                  ? 'Manual'
                                  : `Every ${sp.every_min} min`}
                            </span>
                            {!sp.has_image && <Badge tone="warn">No picture</Badge>}
                          </span>
                        </span>
                      </button>

                      <Switch
                        label={`Enable ${sp.name}`}
                        hideLabel
                        checked={sp.enabled}
                        onChange={(next) => handleToggleEnabled(sp, next)}
                      />
                    </div>
                  )
                })}
              </div>
            )}
          </aside>

          {/* Middle column: Live program preview + draggable/resizable card */}
          {canShowEdit ? (
            <>
              <div
                className={cx(
                  'fc-sp-prev-wrap min-w-0 min-h-0 flex-1 flex-col',
                  mobilePane === 'list' ? 'hidden md:flex' : 'flex',
                )}
              >
                <div className="border-b border-line bg-surface-1 p-2 md:hidden">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    icon={<ArrowLeft size={14} aria-hidden="true" />}
                    onClick={() => setMobilePane('list')}
                  >
                    Sponsors
                  </Button>
                </div>
                <SponsorStage
                  key={selectedId}
                  draft={draft}
                  sponsorId={selectedId}
                  sponsorName={draft.name || selectedSponsor?.name || 'Sponsor'}
                  hasImage={selectedSponsor?.has_image ?? false}
                  imageUrl={previewUrl}
                  disclosureText={disclosureText}
                  view={view}
                  busy={busy}
                  serverSupportsPlace={serverSupportsPlaceRef.current}
                  onResetPlacement={handleResetPlacement}
                  onCommitBox={handleCommitBox}
                  onShowNow={(id) => void handleShowNow(id)}
                  onHide={() => void handleHide()}
                  onAspectMeasured={setImageAspect}
                />
              </div>

              {/* Right column: Settings */}
              <form
                key={selectedId ?? 'new'}
                onSubmit={(e) => void handleSave(e)}
                className={cx('fc-sp-set-col', mobilePane === 'list' ? 'hidden md:flex' : 'flex')}
              >
                <fieldset disabled={busy} className="contents">
                  <div className="fc-sp-set-scroll">
                    <Field label="Name">
                      {(p) => (
                        <Input
                          {...p}
                          value={draft.name}
                          maxLength={SPONSOR_LIMITS.nameMax}
                          placeholder="Northbeam Audio"
                          onChange={(e) => {
                            const name = e.target.value
                            if (name.trim()) {
                              updateExistingDraft(
                                (d) => ({ ...d, name }),
                                TEXT_AUTOSAVE_DEBOUNCE_MS,
                              )
                            } else {
                              // Emptied to type another one: nothing to save yet.
                              setDraft((d) => ({ ...d, name }))
                            }
                          }}
                          onBlur={() => {
                            if (selectedSponsor && !draft.name.trim()) {
                              updateExistingDraft((d) => ({ ...d, name: selectedSponsor.name }), 0)
                            }
                          }}
                        />
                      )}
                    </Field>

                    <div className="flex flex-col gap-1.5">
                      <label
                        htmlFor={fileInputId}
                        className="text-[13.5px] font-semibold text-text"
                      >
                        Picture
                      </label>
                      <input
                        ref={fileInputRef}
                        id={fileInputId}
                        type="file"
                        accept={SPONSOR_IMAGE_TYPES.join(',')}
                        className="sr-only"
                        onChange={(e) => {
                          const picked = e.target.files?.[0] ?? null
                          e.target.value = ''
                          void handleFilePick(picked)
                        }}
                      />
                      <div className="flex items-center gap-2.5">
                        <span className="grid h-10 w-16 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-stage text-text-3">
                          {previewUrl ? (
                            <img src={previewUrl} alt="" className="h-full w-full object-contain" />
                          ) : (
                            <ImageSquare size={16} aria-hidden="true" />
                          )}
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          {selectedSponsor?.has_image || pendingFile
                            ? 'Replace picture'
                            : 'Choose picture'}
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <Field label="Label">
                        {(p) => (
                          <Select
                            {...p}
                            className="fc-sp-sel"
                            value={draft.label}
                            onChange={(e) => {
                              const label = e.target.value as SponsorLabel
                              updateExistingDraft((d) => {
                                const next = { ...d, label }
                                return next.place && serverSupportsPlaceRef.current
                                  ? {
                                      ...next,
                                      place: placeFromBox(cardBoxFromSponsor(next, imageAspect)),
                                    }
                                  : next
                              }, 0)
                            }}
                          >
                            {SPONSOR_LABELS.map((k) => (
                              <option key={k} value={k}>
                                {SPONSOR_LABEL_NAMES[k]}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>

                      <Field label="Language">
                        {(p) => (
                          <Select
                            {...p}
                            className="fc-sp-sel"
                            value={draft.language}
                            onChange={(e) => {
                              const language = e.target.value as SponsorLanguage
                              updateExistingDraft((d) => {
                                const next = { ...d, language }
                                return next.place && serverSupportsPlaceRef.current
                                  ? {
                                      ...next,
                                      place: placeFromBox(cardBoxFromSponsor(next, imageAspect)),
                                    }
                                  : next
                              }, 0)
                            }}
                          >
                            {SPONSOR_LANGUAGES.map((k) => (
                              <option key={k} value={k}>
                                {SPONSOR_LANGUAGE_NAMES[k]}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <span className="text-[13.5px] font-semibold text-text">Placement</span>
                      <div className="flex items-center gap-3">
                        <div className="fc-sp-grid3" role="group" aria-label="Placement">
                          {GRID_CELLS.map((cell) => {
                            const pressed =
                              activeCell?.col === cell.col && activeCell?.row === cell.row
                            return (
                              <button
                                key={`${cell.col}-${cell.row}`}
                                type="button"
                                aria-label={cell.label}
                                aria-pressed={pressed}
                                onClick={() => handlePickGridCell(cell.col, cell.row)}
                              />
                            )
                          })}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <Select
                            aria-label="Size"
                            className="fc-sp-sel"
                            value={customSize ? 'custom' : draft.size}
                            onChange={(e) => handleSizeChange(e.target.value as SponsorSize)}
                          >
                            {customSize && (
                              <option value="custom" disabled>
                                Custom
                              </option>
                            )}
                            {SPONSOR_SIZES.map((s) => (
                              <option key={s} value={s}>
                                {SPONSOR_SIZE_NAMES[s]}
                              </option>
                            ))}
                          </Select>
                          <div className="font-mono text-[11.5px] tabular-nums text-text-3">
                            {`${effectiveBox.w} × ${effectiveBox.h}`}
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <Field label="When">
                        {(p) => (
                          <Select
                            {...p}
                            value={isManual ? 'manual' : 'auto'}
                            onChange={(e) => {
                              const mode = e.target.value
                              updateExistingDraft(
                                (d) => ({
                                  ...d,
                                  every_min: mode === 'manual' ? null : (d.every_min ?? 30),
                                }),
                                0,
                              )
                            }}
                          >
                            <option value="auto">Automatic</option>
                            <option value="manual">Show now only</option>
                          </Select>
                        )}
                      </Field>

                      <Field label="For (s)">
                        {(p) => (
                          <NumberInput
                            {...p}
                            min={SPONSOR_LIMITS.showSMin}
                            max={SPONSOR_LIMITS.showSMax}
                            value={draft.show_s}
                            onValue={(show_s) =>
                              updateExistingDraft(
                                (d) => ({ ...d, show_s }),
                                TEXT_AUTOSAVE_DEBOUNCE_MS,
                              )
                            }
                          />
                        )}
                      </Field>
                    </div>

                    {!isManual && (
                      <Field label="Every (min)">
                        {(p) => (
                          <NumberInput
                            {...p}
                            min={SPONSOR_LIMITS.everyMinMin}
                            max={SPONSOR_LIMITS.everyMinMax}
                            value={draft.every_min ?? 30}
                            onValue={(every_min) =>
                              updateExistingDraft(
                                (d) => ({ ...d, every_min }),
                                TEXT_AUTOSAVE_DEBOUNCE_MS,
                              )
                            }
                          />
                        )}
                      </Field>
                    )}
                  </div>

                  <div className="fc-sp-set-foot">
                    {(selectedId === 'new' || pendingFile !== null) && (
                      <div className="flex items-center gap-2">
                        <Button type="submit" size="sm" variant="primary" busy={busy}>
                          Save
                        </Button>
                        {selectedId === 'new' && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busy}
                            onClick={() => {
                              const first = sponsors[0]
                              if (first) selectSponsor(first.id)
                              else setSelectedId(null)
                              setMobilePane('list')
                            }}
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    )}
                    {selectedId !== 'new' &&
                      selectedSponsor &&
                      (confirmRemoveId === selectedSponsor.id ? (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            busy={busy}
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
            </>
          ) : (
            <div className="col-span-2 flex items-center justify-center p-6 text-[13.5px] text-text-3">
              Select or add a sponsor
            </div>
          )}
        </div>
      ) : reports.length === 0 ? (
        reportsError ? (
          <div className="flex flex-1 items-center justify-center p-6">
            <LoadError error={reportsError} onRetry={() => void loadReports()} />
          </div>
        ) : (
          <div className="flex flex-1 items-center justify-center p-6 text-[13.5px] text-text-2">
            No reports
          </div>
        )
      ) : (
        <div className="fc-sp-rep-scroll" role="list">
          <div className="flex flex-col gap-1.5">
            {reports.map((r) => {
              const incomplete = r.shown < r.planned
              return (
                <button
                  key={`${r.session_id}-${r.sponsor_id}`}
                  type="button"
                  disabled={busy}
                  className="fc-sponsor-fade flex w-full items-center justify-between gap-3 rounded-lg border border-line bg-surface-1 px-3 py-2.5 text-left hover:bg-surface-2 focus-visible:ring-2 focus-visible:ring-accent focus-visible:outline-none"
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
        </div>
      )}
    </div>
  )
}
