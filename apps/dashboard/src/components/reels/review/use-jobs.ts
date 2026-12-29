// The background jobs (the clip queue Reels shares), asked again while any is waiting or running.

import { useCallback, useEffect, useRef, useState } from 'react'
import { jobActive, type ClipJob, type ClipsApi } from '@ferrocast/api'

export const REEL_POLL_MS = 600

export function useJobs(api: ClipsApi) {
  const [jobs, setJobs] = useState<ClipJob[]>([])
  const [offline, setOffline] = useState(false)
  const epoch = useRef(0)
  const seq = useRef(0)
  const applied = useRef(0)
  const added = useRef(new Map<string, { job: ClipJob; seq: number }>())

  const reload = useCallback(async () => {
    const myEpoch = epoch.current
    const s = ++seq.current
    try {
      const r = await api.jobs()
      if (epoch.current !== myEpoch || s < applied.current) return
      applied.current = s
      const seen = new Set(r.jobs.map((j) => j.id))
      const keptAdded: ClipJob[] = []
      for (const [id, entry] of added.current) {
        if (seen.has(id)) {
          added.current.delete(id)
        } else if (entry.seq > s) {
          keptAdded.push(entry.job)
        } else {
          added.current.delete(id)
        }
      }
      setJobs(keptAdded.length > 0 ? [...keptAdded, ...r.jobs] : r.jobs)
      setOffline(false)
    } catch {
      if (epoch.current === myEpoch && s >= applied.current) setOffline(true)
    }
  }, [api])

  useEffect(() => {
    epoch.current += 1
    seq.current = 0
    applied.current = 0
    added.current.clear()
    setJobs([])
    setOffline(false)
    void reload()
    return () => {
      epoch.current += 1
    }
  }, [api, reload])

  const active = jobs.some(jobActive)
  useEffect(() => {
    if (!active) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | null = null
    const step = async () => {
      await reload()
      if (!cancelled) timer = setTimeout(() => void step(), REEL_POLL_MS)
    }
    timer = setTimeout(() => void step(), REEL_POLL_MS)
    return () => {
      cancelled = true
      if (timer) clearTimeout(timer)
    }
  }, [active, reload])

  /** A job just started: shown at once, then polled. */
  const add = useCallback((j: ClipJob) => {
    const s = ++seq.current
    added.current.set(j.id, { job: j, seq: s })
    setJobs((all) => [j, ...all.filter((x) => x.id !== j.id)])
  }, [])

  const cancel = useCallback(
    (id: string) => {
      api
        .cancelJob(id)
        .then(() => reload())
        .catch(() => reload())
    },
    [api, reload],
  )
  return { jobs, offline, reload, add, cancel }
}

export type Jobs = ReturnType<typeof useJobs>
