import { useCallback, useEffect, useState } from 'react'
import {
  describeError,
  jobActive,
  layoutMain,
  type ClipsApi,
  type ClipsOverview,
} from '@ferrocast/api'
import { Button, Dialog, Input, Segmented } from '@ferrocast/ui'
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

  useEffect(() => {
    if (!open) return
    setName(fileName(title))
    setFps(docFps)
    setExportItem(null)
    setSubmitting(false)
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
  }, [open, title, docFps, clipsApi])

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
