import { useCallback, useEffect, useRef, useState } from 'react'
import {
  describeError,
  jobActive,
  type ClipJob,
  type PackAsset,
  type PackKind,
  type PackView,
  type ReelsApi,
} from '@ferrocast/api'
import { toast } from '@ferrocast/ui'
import type { Jobs } from '../review/use-jobs'

export interface InstalledAsset {
  packId: string
  packName: string
  asset: PackAsset
}

export function usePacks(api: ReelsApi, jobs: Jobs) {
  const [packs, setPacks] = useState<PackView[]>([])
  const [usedBytes, setUsedBytes] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [starting, setStarting] = useState<ReadonlySet<string>>(new Set())
  const [startedJobs, setStartedJobs] = useState<Record<string, string>>({})
  /** How many installs finished: the preview tries its missing files again after each. */
  const [installs, setInstalls] = useState(0)
  const seenActiveRef = useRef<Set<string>>(new Set())
  const reloadedJobsRef = useRef<Set<string>>(new Set())

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await api.packs()
        setPacks(res.packs)
        setUsedBytes(res.used_bytes)
        setError(null)
      } catch (e) {
        setError(e)
      } finally {
        if (!silent) setLoading(false)
      }
    },
    [api],
  )

  useEffect(() => {
    void load()
  }, [load])

  const jobFor = useCallback(
    (p: PackView): ClipJob | undefined =>
      jobs.jobs.find((j) => j.id === startedJobs[p.id]) ??
      jobs.jobs.find((j) => j.kind === 'pack' && jobActive(j) && j.label.includes(p.name)),
    [jobs.jobs, startedJobs],
  )

  // Track every pack job we started or saw running so rapid/sequential installs still reload packs even when older jobs prune out of the poll response.
  useEffect(() => {
    const trackedIds = new Set(Object.values(startedJobs))
    let shouldReload = false
    for (const j of jobs.jobs) {
      if (j.kind !== 'pack') continue
      if (jobActive(j)) {
        seenActiveRef.current.add(j.id)
      } else if (j.state === 'done' && (trackedIds.has(j.id) || seenActiveRef.current.has(j.id))) {
        if (!reloadedJobsRef.current.has(j.id)) {
          reloadedJobsRef.current.add(j.id)
          shouldReload = true
        }
      }
    }
    if (!shouldReload) return
    setInstalls((n) => n + 1)
    void load(true)
  }, [jobs.jobs, startedJobs, load])

  const install = useCallback(
    async (packId: string) => {
      setStarting((prev) => new Set(prev).add(packId))
      try {
        const job = await api.installPack(packId)
        reloadedJobsRef.current.delete(job.id)
        seenActiveRef.current.add(job.id)
        jobs.add(job)
        setStartedJobs((prev) => ({ ...prev, [packId]: job.id }))
      } catch (e) {
        const d = describeError(e)
        toast({ tone: 'error', message: d.message, hint: d.hint })
      } finally {
        setStarting((prev) => {
          const next = new Set(prev)
          next.delete(packId)
          return next
        })
      }
    },
    [api, jobs],
  )

  const assetsOfKind = useCallback(
    (kind: PackKind): InstalledAsset[] => {
      const out: InstalledAsset[] = []
      for (const p of packs) {
        if (p.state === 'none') continue
        for (const asset of p.assets) {
          if (asset.kind === kind) {
            out.push({ packId: p.id, packName: p.name, asset })
          }
        }
      }
      return out
    },
    [packs],
  )

  const packsWithKind = useCallback(
    (kind: PackKind): PackView[] =>
      packs.filter((p) => (p.counts[`${kind}s`] ?? 0) > 0 || p.assets.some((a) => a.kind === kind)),
    [packs],
  )

  const reload = useCallback(() => load(false), [load])

  return {
    packs,
    usedBytes,
    installs,
    loading,
    error,
    starting,
    reload,
    install,
    cancel: jobs.cancel,
    jobFor,
    assetsOfKind,
    packsWithKind,
  }
}

export type PacksState = ReturnType<typeof usePacks>
