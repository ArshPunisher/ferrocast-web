import { useEffect, useRef } from 'react'
import type { ReelDoc, ReelsApi } from '@ferrocast/api'
import type { ReelClock } from './clock'
import { PlayerEngine } from './engine'

export interface ReelPlayerProps {
  api: ReelsApi
  reelId: string
  doc: ReelDoc
  clock: ReelClock
  className?: string
  /** A plain sentence about something that can't be shown, with what to do. */
  onProblem?: (message: string) => void
}

/** The live preview. Give it a size; it keeps the canvas's shape inside it. */
export function ReelPlayer({ api, reelId, doc, clock, className, onProblem }: ReelPlayerProps) {
  const host = useRef<HTMLDivElement>(null)
  const engine = useRef<PlayerEngine | null>(null)
  // Read when needed: a parent making `reelsApi(client)` on each render must not restart us.
  const latest = useRef({ api, onProblem })
  useEffect(() => {
    latest.current = { api, onProblem }
  })

  useEffect(() => {
    const made = new PlayerEngine(host.current!, {
      api: () => latest.current.api,
      reelId,
      clock,
      onProblem: (message) => latest.current.onProblem?.(message),
    })
    engine.current = made
    return () => {
      engine.current = null
      made.destroy()
    }
  }, [reelId, clock])

  useEffect(() => {
    engine.current?.setDoc(doc)
  }, [doc, reelId, clock])

  return (
    <div ref={host} className={className} style={{ position: 'relative', overflow: 'hidden' }} />
  )
}
