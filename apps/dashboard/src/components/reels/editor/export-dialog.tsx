import { useCallback, useEffect, useRef, useState } from 'react'
import {
  describeError,
  jobActive,
  layoutMain,
  type ClipsApi,
  type ClipsOverview,
  type ReelHookFrame,
} from '@ferrocast/api'
import { Button, Dialog, Input, Segmented, cx, toast } from '@ferrocast/ui'
import { ExportView, type Export as ExportItem } from '../review/export-view'
import { fileName } from '../review/names'
import type { Jobs } from '../review/use-jobs'
import { useEditor } from './context'
import { useDocSelector } from './use-store'

export function ExportDialog({
  open,
  onClose,
  clipsApi,
  jobs,
}: {
  open: boolean
  onClose: () => void
  clipsApi: ClipsApi
  jobs: Jobs
}) {
  const { api, reelId, store } = useEditor()
  const title = useDocSelector((d) => d.title)
  const canvas = useDocSelector((d) => d.canvas)
  const docFps = canvas.fps

  const fullHeight = Math.min(2160, Math.max(360, Math.round(canvas.h / 2) * 2))
  const fastHeight = Math.min(fullHeight, Math.max(360, Math.round((fullHeight * (2 / 3)) / 2) * 2))
  const widthFor = (h: number) =>
    Math.max(2, Math.round((canvas.w * h) / Math.max(1, canvas.h) / 2) * 2)
  const fullDims = `${widthFor(fullHeight)}×${fullHeight}`
  const fastDims = `${widthFor(fastHeight)}×${fastHeight}`

  const [name, setName] = useState('')
  const [tier, setTier] = useState<'full' | 'fast'>('full')
  const [fps, setFps] = useState<30 | 60>(docFps)
  const height = tier === 'fast' ? fastHeight : fullHeight
  const [submitting, setSubmitting] = useState(false)
  const [exportItem, setExportItem] = useState<ExportItem | null>(null)
  const [library, setLibrary] = useState<ClipsOverview | null>(null)
  const [hookFrames, setHookFrames] = useState<ReelHookFrame[]>([])
  const [selectedAt, setSelectedAt] = useState<number | null>(null)
  const [findingFrames, setFindingFrames] = useState(false)
  const [savingCover, setSavingCover] = useState(false)
  const [coverError, setCoverError] = useState<string | null>(null)
  const coverGenRef = useRef(0)

  useEffect(() => {
    coverGenRef.current += 1
    if (!open) return
    setName(fileName(title))
    setFps(docFps)
    setExportItem(null)
    setSubmitting(false)
    setHookFrames([])
    setSelectedAt(null)
    setFindingFrames(false)
    setSavingCover(false)
    setCoverError(null)
    let alive = true
    clipsApi
      .list()
      .then((res) => {
        if (alive) setLibrary(res)
      })
      .catch(() => {})
    return () => {
      alive = false
      coverGenRef.current += 1
    }
  }, [open, reelId, title, docFps, clipsApi])

  const activeJobId = exportItem?.job ?? null
  const activeJob = activeJobId ? jobs.jobs.find((j) => j.id === activeJobId) : undefined
  const jobFinished = Boolean(activeJob && !jobActive(activeJob))

  useEffect(() => {
    if (!open || !jobFinished) return
    let alive = true
    clipsApi
      .list()
      .then((res) => {
        if (alive) setLibrary(res)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [open, jobFinished, clipsApi])

  const findCoverFrames = useCallback(async () => {
    if (typeof api.hookFrames !== 'function') return
    const gen = ++coverGenRef.current
    setFindingFrames(true)
    setCoverError(null)
    try {
      const st = store.getState()
      if (st.dirty) {
        const saved = await st.flushSave()
        if (gen !== coverGenRef.current) return
        if (!saved) {
          setCoverError(st.saveError ?? 'Save failed before finding cover frames.')
          return
        }
      }
      const res = await api.hookFrames(reelId)
      if (gen !== coverGenRef.current) return
      setHookFrames(res.frames)
      setSelectedAt(res.frames[0]?.at_ms ?? null)
    } catch (e) {
      if (gen !== coverGenRef.current) return
      setCoverError(describeError(e).message)
    } finally {
      if (gen === coverGenRef.current) setFindingFrames(false)
    }
  }, [api, reelId, store])

  const saveCoverPng = useCallback(async () => {
    if (selectedAt === null || typeof api.exportThumbnail !== 'function') return
    const gen = ++coverGenRef.current
    setSavingCover(true)
    setCoverError(null)
    try {
      const st = store.getState()
      if (st.dirty) {
        const saved = await st.flushSave()
        if (gen !== coverGenRef.current) return
        if (!saved) {
          setCoverError(st.saveError ?? 'Save failed before saving cover.')
          return
        }
      }
      const saved = await api.exportThumbnail(reelId, {
        at_ms: selectedAt,
        name: name.trim() || fileName(title),
      })
      if (gen !== coverGenRef.current) return
      toast({ tone: 'ok', message: `Cover saved as ${saved.file}.` })
    } catch (e) {
      if (gen !== coverGenRef.current) return
      setCoverError(describeError(e).message)
    } finally {
      if (gen === coverGenRef.current) setSavingCover(false)
    }
  }, [api, reelId, store, selectedAt, name, title])

  const startExport = useCallback(async () => {
    setSubmitting(true)
    const st = store.getState()
    const totalDur = layoutMain(st.doc.main).total
    if (st.dirty) {
      const saved = await st.flushSave()
      if (!saved) {
        setExportItem({
          reel: reelId,
          title: title || 'Reel',
          dur: totalDur,
          job: null,
          error: {
            message: st.saveError ?? 'Save failed before export.',
            hint: 'Resolve the save error first.',
          },
        })
        setSubmitting(false)
        return
      }
    }
    const chosenName = name.trim() || fileName(title)
    try {
      const job = await api.export(reelId, {
        name: chosenName,
        height,
        fps,
      })
      jobs.add(job)
      setExportItem({
        reel: reelId,
        title: title || chosenName,
        dur: totalDur,
        job: job.id,
        error: null,
      })
    } catch (e) {
      const d = describeError(e)
      setExportItem({
        reel: reelId,
        title: title || chosenName,
        dur: totalDur,
        job: null,
        error: { message: d.message, hint: d.hint },
      })
    } finally {
      setSubmitting(false)
    }
  }, [api, reelId, store, title, name, height, fps, jobs])

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={exportItem ? 'Export reel' : 'Export settings'}
      size="md"
    >
      {!exportItem ? (
        <div className="re-export-form">
          <label className="re-field">
            <span className="re-label">File name</span>
            <Input
              aria-label="Export file name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>

          <div className="re-field">
            <span className="re-label">Size</span>
            <Segmented<'full' | 'fast'>
              label="Export resolution"
              size="sm"
              value={tier}
              onChange={(v) => setTier(v === 'fast' ? 'fast' : 'full')}
              options={[
                { value: 'full', label: `Full (${fullDims})` },
                { value: 'fast', label: `Fast (${fastDims})` },
              ]}
            />
          </div>

          <div className="re-field">
            <span className="re-label">Frame rate</span>
            <Segmented<'30' | '60'>
              label="Export frame rate"
              size="sm"
              value={String(fps) as '30' | '60'}
              onChange={(v) => setFps(v === '60' ? 60 : 30)}
              options={[
                { value: '30', label: '30 fps' },
                { value: '60', label: '60 fps' },
              ]}
            />
          </div>

          {typeof api.hookFrames === 'function' && (
            <div className="re-field">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="re-label">Cover frame</span>
                <Button
                  size="xs"
                  variant="secondary"
                  busy={findingFrames}
                  onClick={() => void findCoverFrames()}
                >
                  {hookFrames.length > 0 ? 'Refresh frames' : 'Find best frames'}
                </Button>
              </div>
              {coverError && (
                <p role="alert" className="m-0 text-[12.5px] font-medium text-danger">
                  {coverError}
                </p>
              )}
              {hookFrames.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div
                    role="radiogroup"
                    aria-label="Cover frame candidates"
                    className="grid grid-cols-3 gap-2"
                  >
                    {hookFrames.map((f) => {
                      const active = selectedAt === f.at_ms
                      const sec = (f.at_ms / 1000).toFixed(1)
                      return (
                        <button
                          key={f.at_ms}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={`${f.label} at ${sec}s`}
                          onClick={() => setSelectedAt(f.at_ms)}
                          className={cx(
                            'flex flex-col overflow-hidden rounded-[8px] border bg-surface-2 text-left transition-colors focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
                            active
                              ? 'border-accent ring-1 ring-accent'
                              : 'border-line hover:border-line-strong',
                          )}
                        >
                          <img
                            src={f.image}
                            alt={`${f.label} frame at ${sec} seconds`}
                            style={{ aspectRatio: `${canvas.w} / ${canvas.h}` }}
                            className="max-h-36 w-full bg-inset object-cover"
                          />
                          <span className="flex items-center justify-between gap-1 px-1.5 py-1 text-[11px] font-semibold">
                            <span className="truncate text-text">{f.label}</span>
                            <span className="font-mono text-text-3 tabular-nums">{sec}s</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                  {typeof api.exportThumbnail === 'function' && (
                    <Button
                      size="xs"
                      variant="secondary"
                      busy={savingCover}
                      disabled={selectedAt === null}
                      onClick={() => void saveCoverPng()}
                      className="self-start"
                    >
                      Save PNG cover
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="re-dialog-actions">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={submitting}
              onClick={() => void startExport()}
            >
              {submitting ? 'Starting' : 'Export'}
            </Button>
          </div>
        </div>
      ) : (
        <ExportView
          api={clipsApi}
          reels={api}
          items={[exportItem]}
          jobs={jobs}
          library={library}
          onRetry={() => void startExport()}
          onBack={onClose}
        />
      )}
    </Dialog>
  )
}
