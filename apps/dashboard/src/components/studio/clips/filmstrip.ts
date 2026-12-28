// Filmstrip frame extraction for the clip trim strip.
// Uses a second hidden, muted <video preload="metadata"> so long recordings seek via HTTP Range
// without downloading the entire file, extracting frames sequentially and freeing on close.

import { useEffect, useState } from 'react'

export const FILMSTRIP_COUNT = 11
const THUMB_MAX_SIDE = 128
const LOAD_TIMEOUT_MS = 8000
const SEEK_TIMEOUT_MS = 2500

function isCrossOrigin(url: string): boolean {
  try {
    return new URL(url, location.href).origin !== location.origin
  } catch {
    return false
  }
}

function emptyStrip(): (string | null)[] {
  return Array.from({ length: FILMSTRIP_COUNT }, () => null)
}

/** Extracts ~11 sequential thumbnails from a clip URL once enabled, returning plain null slots on failure. */
export function useFilmstrip(src: string | null, enabled: boolean): (string | null)[] {
  const [frames, setFrames] = useState<(string | null)[]>(emptyStrip)

  useEffect(() => {
    setFrames(emptyStrip())
    if (!enabled || !src || typeof document === 'undefined') return

    let cancelled = false
    let freed = false
    let activeTimer: ReturnType<typeof setTimeout> | undefined
    let resolveWait: (() => void) | null = null
    let canvas: HTMLCanvasElement | null = null
    const video = document.createElement('video')
    video.muted = true
    video.defaultMuted = true
    video.volume = 0
    video.playsInline = true
    video.preload = 'metadata'
    if (isCrossOrigin(src)) video.crossOrigin = 'anonymous'

    const freeResources = () => {
      if (freed) return
      freed = true
      video.onloadedmetadata = null
      video.onseeked = null
      video.onerror = null
      try {
        video.pause()
      } catch {
        // Ignore in environments without full HTMLMediaElement implementation.
      }
      video.removeAttribute('src')
      try {
        video.load()
      } catch {
        // Ignore in environments without full HTMLMediaElement implementation.
      }
      if (canvas) {
        canvas.width = 0
        canvas.height = 0
        canvas = null
      }
    }

    const cancelPendingWait = () => {
      if (activeTimer !== undefined) {
        clearTimeout(activeTimer)
        activeTimer = undefined
      }
      if (resolveWait) {
        const done = resolveWait
        resolveWait = null
        done()
      }
    }

    const waitEvent = (kind: 'loadedmetadata' | 'seeked', timeoutMs: number): Promise<boolean> =>
      new Promise((resolve) => {
        if (cancelled) {
          resolve(false)
          return
        }
        let settled = false
        const finish = (ok: boolean) => {
          if (settled) return
          settled = true
          if (activeTimer !== undefined) {
            clearTimeout(activeTimer)
            activeTimer = undefined
          }
          resolveWait = null
          video.onloadedmetadata = null
          video.onseeked = null
          video.onerror = null
          resolve(ok)
        }
        resolveWait = () => finish(false)
        activeTimer = setTimeout(() => finish(false), timeoutMs)
        video.onerror = () => finish(false)
        if (kind === 'loadedmetadata') {
          if (video.readyState >= 1) {
            finish(true)
            return
          }
          video.onloadedmetadata = () => finish(true)
        } else {
          video.onseeked = () => finish(true)
        }
      })

    const run = async () => {
      video.src = src
      const metaOk = await waitEvent('loadedmetadata', LOAD_TIMEOUT_MS)
      if (!metaOk || cancelled) return

      const dur = video.duration
      if (!Number.isFinite(dur) || dur <= 0) return

      canvas = document.createElement('canvas')
      const ctx = canvas.getContext('2d')
      if (!ctx) return

      for (let i = 0; i < FILMSTRIP_COUNT; i++) {
        if (cancelled) break
        const target = Math.max(
          0,
          Math.min(Math.max(0, dur - 0.05), ((i + 0.5) / FILMSTRIP_COUNT) * dur),
        )
        const seekPromise = waitEvent('seeked', SEEK_TIMEOUT_MS)
        try {
          video.currentTime = target
        } catch {
          cancelPendingWait()
          break
        }
        const seekOk = await seekPromise
        if (!seekOk || cancelled) break

        const vw = video.videoWidth
        const vh = video.videoHeight
        if (vw <= 0 || vh <= 0) continue

        if (vw >= vh) {
          canvas.width = THUMB_MAX_SIDE
          canvas.height = Math.max(24, Math.round((THUMB_MAX_SIDE * vh) / vw))
        } else {
          canvas.height = THUMB_MAX_SIDE
          canvas.width = Math.max(24, Math.round((THUMB_MAX_SIDE * vw) / vh))
        }

        try {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72)
          if (!cancelled && dataUrl) {
            setFrames((prev) => prev.map((x, idx) => (idx === i ? dataUrl : x)))
          }
        } catch {
          // Cross-origin / unreadable frames leave the slot plain grey without failing the strip.
          break
        }

        // Yield between frames so UI interactions and playback never block.
        await new Promise<void>((r) => {
          resolveWait = r
          activeTimer = setTimeout(() => {
            activeTimer = undefined
            resolveWait = null
            r()
          }, 0)
        })
      }
    }

    void run().finally(freeResources)

    return () => {
      cancelled = true
      cancelPendingWait()
      freeResources()
    }
  }, [src, enabled])

  return frames
}
