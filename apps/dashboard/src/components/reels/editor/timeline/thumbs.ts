import type { Ms, ProxyView, ReelsApi } from '@ferrocast/api'

export const THUMB_BUCKET_MS = 2000
const THUMB_W = 128
const MAX_CACHED_THUMBS = 240
const SEEK_TIMEOUT_MS = 2000
const LOAD_TIMEOUT_MS = 6000

export interface ThumbCache {
  ensureRange(media: string, fromMs: Ms, toMs: Ms): void
  getFrame(media: string, sourceMs: Ms): HTMLCanvasElement | null
  subscribe(media: string, onUpdate: () => void): () => void
  setPlaying(playing: boolean): void
  /** The preview copies were made (again): looks once more for what they didn't hold. */
  renew(): void
  dispose(): void
}

function quantizeSourceMs(sourceMs: Ms): Ms {
  return Math.max(0, Math.floor(sourceMs / THUMB_BUCKET_MS) * THUMB_BUCKET_MS)
}

/**
 * Lazily extracts and caches low-resolution video thumbnails from the reel's proxy copies.
 * Extraction runs serially at low cost and pauses immediately whenever playback is active.
 */
export function createThumbCache(
  api: ReelsApi | undefined,
  reelId: string,
  isPlaying: () => boolean,
): ThumbCache {
  const frames = new Map<string, HTMLCanvasElement>()
  const attempted = new Set<string>()
  const listeners = new Map<string, Set<() => void>>()
  const queue: { media: string; bucketMs: Ms }[] = []
  const queuedKeys = new Set<string>()

  let copies = 0
  let proxyView: ProxyView | null = null
  let proxyPromise: Promise<ProxyView | null> | null = null
  let pumping = false
  let paused = isPlaying()
  let disposed = false

  const emit = (media: string) => {
    const subs = listeners.get(media)
    if (!subs) return
    for (const cb of subs) cb()
  }

  const keyFor = (media: string, bucketMs: Ms) => `${media}:${bucketMs}`

  const loadProxy = (): Promise<ProxyView | null> => {
    if (proxyView) return Promise.resolve(proxyView)
    if (proxyPromise) return proxyPromise
    if (!api || typeof api.proxy !== 'function' || typeof api.proxyUrl !== 'function') {
      return Promise.resolve(null)
    }
    const at = copies
    proxyPromise = api
      .proxy(reelId)
      .then((view) => {
        if (!disposed && at === copies) proxyView = view
        return view
      })
      .catch(() => null)
    return proxyPromise
  }

  const putFrame = (key: string, canvas: HTMLCanvasElement) => {
    if (frames.size >= MAX_CACHED_THUMBS) {
      const oldest = frames.keys().next().value
      if (oldest !== undefined) frames.delete(oldest)
    }
    frames.set(key, canvas)
  }

  const openSilentVideo = async (url: string): Promise<HTMLVideoElement | null> => {
    if (typeof document === 'undefined' || disposed || paused || isPlaying()) return null
    const video = document.createElement('video')
    video.muted = true
    video.defaultMuted = true
    video.volume = 0
    video.playsInline = true
    video.preload = 'auto'
    try {
      if (new URL(url, location.href).origin !== location.origin) {
        video.crossOrigin = 'anonymous'
      }
    } catch {
      // Ignore relative URL edge cases.
    }

    const ok = await new Promise<boolean>((resolve) => {
      let settled = false
      const finish = (v: boolean) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        video.onloadeddata = null
        video.onerror = null
        resolve(v)
      }
      const timer = setTimeout(() => finish(false), LOAD_TIMEOUT_MS)
      video.onloadeddata = () => finish(true)
      video.onerror = () => finish(false)
      video.src = url
    })

    if (!ok || disposed || video.videoWidth <= 0 || video.videoHeight <= 0) {
      video.removeAttribute('src')
      video.load()
      return null
    }
    return video
  }

  const seekAndCapture = async (
    video: HTMLVideoElement,
    seekSec: number,
  ): Promise<HTMLCanvasElement | null> => {
    if (disposed || paused || isPlaying()) return null
    const clampedSec = Number.isFinite(video.duration)
      ? Math.max(0, Math.min(Math.max(0, video.duration - 0.05), seekSec))
      : Math.max(0, seekSec)

    const seekOk = await new Promise<boolean>((resolve) => {
      let settled = false
      // Made before `finish` can run: the first picture is already there and finishes at once.
      const timer = setTimeout(() => finish(false), SEEK_TIMEOUT_MS)
      const finish = (v: boolean) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        video.onseeked = null
        video.onerror = null
        resolve(v)
      }
      if (Math.abs(video.currentTime - clampedSec) < 0.04 && video.readyState >= 2) {
        finish(true)
        return
      }
      video.onseeked = () => finish(true)
      video.onerror = () => finish(false)
      video.currentTime = clampedSec
    })

    if (!seekOk || disposed || paused || isPlaying()) return null
    const vw = video.videoWidth
    const vh = video.videoHeight
    if (vw <= 0 || vh <= 0) return null

    const canvas = document.createElement('canvas')
    canvas.width = THUMB_W
    canvas.height = Math.max(24, Math.round((THUMB_W * vh) / vw))
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    try {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    } catch {
      return null
    }
    return canvas
  }

  const pump = async () => {
    if (pumping || disposed || paused || isPlaying() || queue.length === 0) return
    pumping = true
    let activeMedia = ''
    let activeVideo: HTMLVideoElement | null = null

    const releaseVideo = () => {
      if (!activeVideo) return
      activeVideo.pause()
      activeVideo.removeAttribute('src')
      activeVideo.load()
      activeVideo = null
      activeMedia = ''
    }

    const at = copies
    try {
      const view = await loadProxy()
      if (!view || disposed || paused || isPlaying()) return

      while (queue.length > 0 && at === copies && !disposed && !paused && !isPlaying()) {
        const job = queue.shift()!
        const key = keyFor(job.media, job.bucketMs)
        queuedKeys.delete(key)
        if (frames.has(key) || attempted.has(key)) continue

        const copy = view.media[job.media]
        if (!copy) {
          attempted.add(key)
          continue
        }
        if (job.bucketMs < copy.from - 500 || job.bucketMs > copy.to + 500) {
          attempted.add(key)
          continue
        }

        if (activeMedia !== job.media) {
          releaseVideo()
          const url = api!.proxyUrl(reelId, job.media)
          if (!url) {
            attempted.add(key)
            continue
          }
          activeVideo = await openSilentVideo(url)
          if (!activeVideo) {
            attempted.add(key)
            continue
          }
          activeMedia = job.media
        }

        const captured = await seekAndCapture(
          activeVideo!,
          Math.max(0, job.bucketMs - copy.from) / 1000,
        )
        if (paused || isPlaying() || disposed) {
          // Re-enqueue unfinished item cleanly so pausing resumes where it stopped.
          if (!disposed && !frames.has(key)) {
            queue.unshift(job)
            queuedKeys.add(key)
          }
          break
        }
        attempted.add(key)
        if (captured) {
          putFrame(key, captured)
          emit(job.media)
        }
      }
    } finally {
      releaseVideo()
      pumping = false
      if (at !== copies) void pump()
    }
  }

  return {
    ensureRange(media, fromMs, toMs) {
      if (disposed) return
      const startB = quantizeSourceMs(Math.min(fromMs, toMs))
      const endB = quantizeSourceMs(Math.max(fromMs, toMs))
      let added = false
      for (let b = startB; b <= endB; b += THUMB_BUCKET_MS) {
        const key = keyFor(media, b)
        if (frames.has(key) || attempted.has(key) || queuedKeys.has(key)) continue
        queuedKeys.add(key)
        queue.push({ media, bucketMs: b })
        added = true
      }
      if (added && !paused && !isPlaying()) void pump()
    },

    getFrame(media, sourceMs) {
      const exact = frames.get(keyFor(media, quantizeSourceMs(sourceMs)))
      if (exact) return exact
      // Fallback to nearest nearby cached bucket (`+- THUMB_BUCKET_MS`) while decoding adjacent tiles.
      const base = quantizeSourceMs(sourceMs)
      return (
        frames.get(keyFor(media, Math.max(0, base - THUMB_BUCKET_MS))) ??
        frames.get(keyFor(media, base + THUMB_BUCKET_MS)) ??
        null
      )
    },

    subscribe(media, onUpdate) {
      let subs = listeners.get(media)
      if (!subs) {
        subs = new Set()
        listeners.set(media, subs)
      }
      subs.add(onUpdate)
      return () => {
        subs.delete(onUpdate)
      }
    },

    setPlaying(playing) {
      paused = playing
      if (!playing && !disposed && queue.length > 0) {
        void pump()
      }
    },

    renew() {
      copies++
      proxyView = null
      proxyPromise = null
      attempted.clear()
      for (const media of listeners.keys()) emit(media)
    },

    dispose() {
      disposed = true
      queue.length = 0
      queuedKeys.clear()
      listeners.clear()
      frames.clear()
    },
  }
}
