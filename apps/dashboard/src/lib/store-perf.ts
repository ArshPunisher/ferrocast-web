// Local performance scorer (Phase 3 #18): computes a machine-local render cost score for
// Store overlays, themes, alerts, and widgets inside a temporary hidden test container using
// the real Ferrocast renderer. Runs strictly locally with zero network calls or telemetry.

import type { Design, Overlay, StoreItem, Widget } from '@ferrocast/api'
import { buildDesignAlert, createOverlay, type OverlayRuntime } from '@ferrocast/overlays'

export interface LocalPerfReport {
  score: number
  tier: 'light' | 'balanced' | 'heavy'
  label: string
  mountMs: number
  nodeCount: number
  /** Layers on air at once: a theme shows one scene at a time, so its biggest scene. */
  layerCount: number
  /** Video layers decoding at once (a Mac copy or a poster of the same clip is not another one). */
  videoCount: number
  hasBlurOrFx: boolean
  measuredAt: number
  summary: string
}

const CACHE = new Map<string, LocalPerfReport>()
// The first overlay mounted on a page pays one-time costs (its stylesheet, first layout) that no
// pack causes. One throwaway mount, before the first timed one, keeps them out of every score.
let warmedUp = false

const isVideoLayer = (w: Widget): boolean =>
  w.kind === 'layer' && (w.config as { type?: unknown }).type === 'video'

/**
 * What one scene costs while it is on air. A theme's scenes never play together, so a theme is
 * scored by its heaviest scene, not by the sum of all of them (which also made every theme with
 * five scenes look five times as big).
 */
function analyzeScene(layers: readonly Widget[]): {
  layers: number
  videos: number
  hasBlurOrFx: boolean
} {
  return {
    layers: layers.length,
    // One decoder per video layer. `alt_media` (the Mac copy) and `poster` are the same clip
    // shown by another file or as a still: they are not extra layers or extra decoders.
    videos: layers.filter(isVideoLayer).length,
    hasBlurOrFx: layers.some((w) => JSON.stringify(w.config).includes('blur')),
  }
}

function analyzeDesignComplexity(d: Design): {
  layers: number
  videos: number
  hasBlurOrFx: boolean
} {
  if (d.kind === 'theme') {
    // The scene that costs the most, taken whole: its layers, clips and effects go together.
    // (Per-field maxima would mix a layer-heavy scene with a clip-heavy one that never plays.)
    const cost = (c: ReturnType<typeof analyzeScene>) =>
      scoreFromMetrics(1.2, Math.max(4, c.layers * 4), c.layers, c.videos, c.hasBlurOrFx).score
    const scenes = d.content.scenes.map((s) => analyzeScene(s.layers))
    return scenes.reduce(
      (worst, c) => (cost(c) < cost(worst) ? c : worst),
      scenes[0] ?? { layers: 0, videos: 0, hasBlurOrFx: false },
    )
  }
  if (d.kind === 'scene') return analyzeScene(d.content.layers)
  if (d.kind === 'widget') {
    return { layers: 1, videos: 0, hasBlurOrFx: false }
  }
  const hasBlurOrFx = Object.values(d.content.events).some((ev) =>
    ev?.variations.some(
      (v) =>
        (v.look.motion?.particles ?? 'none') !== 'none' || v.look.css.includes('backdrop-filter'),
    ),
  )
  // One alert plays at a time: its clip (if any) is one decoder, whatever Mac copy it has.
  const videos = Object.values(d.content.events).some((ev) =>
    ev?.variations.some((v) => v.look.media.kind === 'video'),
  )
    ? 1
    : 0
  return { layers: 4, videos, hasBlurOrFx }
}

function buildBenchOverlay(d: Design): Overlay | null {
  if (d.kind === 'theme') {
    const s = d.content.scenes[0]
    if (!s) return null
    return {
      id: `bench-${d.id}`,
      name: s.name,
      url: '',
      width: s.width,
      height: s.height,
      widgets: s.layers,
      updated_at: 0,
      design: null,
    }
  }
  if (d.kind === 'scene') {
    return {
      id: `bench-${d.id}`,
      name: d.name,
      url: '',
      width: d.content.width,
      height: d.content.height,
      widgets: d.content.layers,
      updated_at: 0,
      design: null,
    }
  }
  if (d.kind === 'widget') {
    return {
      id: `bench-${d.id}`,
      name: d.name,
      url: '',
      width: Math.max(320, d.content.w + 80),
      height: Math.max(180, d.content.h + 80),
      widgets: [
        {
          id: 'w-bench',
          kind: d.content.widget,
          x: 40,
          y: 40,
          w: d.content.w,
          h: d.content.h,
          config: {
            ...d.content.config,
            style: d.content.style,
          },
        } as Overlay['widgets'][number],
      ],
      updated_at: 0,
      design: null,
    }
  }
  return null
}

/** What the tier is called to a person: no score, no jargon. */
export function perfWords(tier: LocalPerfReport['tier']): string {
  return tier === 'light'
    ? 'Very light'
    : tier === 'balanced'
      ? 'Runs smoothly'
      : 'Needs a strong PC'
}

/** Store card exception tag: only heavy packs carry a tag; light/balanced show nothing. */
export function perfException(tier: LocalPerfReport['tier']): 'Heavy' | null {
  return tier === 'heavy' ? 'Heavy' : null
}

export function scoreFromMetrics(
  mountMs: number,
  nodeCount: number,
  layerCount: number,
  videoCount: number,
  hasBlurOrFx: boolean,
): LocalPerfReport {
  const timePenalty = Math.min(28, Math.max(0, (mountMs - 2) * 1.4))
  const domPenalty = Math.min(24, Math.max(0, (nodeCount - 12) * 0.25))
  const layerPenalty = Math.min(18, Math.max(0, (layerCount - 2) * 1.8))
  // A looping clip costs a decoder while it is on air, whatever its file size: the size of the
  // download says nothing about how hard the pack is to draw, so it is not scored.
  const videoPenalty = Math.min(24, videoCount * 5)
  const fxPenalty = hasBlurOrFx ? 6 : 0
  const score = Math.round(
    Math.max(
      15,
      Math.min(100, 100 - timePenalty - domPenalty - layerPenalty - videoPenalty - fxPenalty),
    ),
  )
  const tier: LocalPerfReport['tier'] = score >= 82 ? 'light' : score >= 58 ? 'balanced' : 'heavy'
  const label = tier === 'light' ? 'Featherweight' : tier === 'balanced' ? 'Balanced' : 'Demanding'
  const roundedMs = Math.round(mountMs * 10) / 10
  return {
    score,
    tier,
    label,
    mountMs: roundedMs,
    nodeCount,
    layerCount,
    videoCount,
    hasBlurOrFx,
    measuredAt: Date.now(),
    summary: `${roundedMs} ms local mount · ${nodeCount} nodes · ${layerCount} layers${videoCount > 0 ? ` · ${videoCount} video${videoCount > 1 ? 's' : ''}` : ''}${hasBlurOrFx ? ' · GPU FX' : ''}`,
  }
}

function estimatedLayersForSlimItem(item: StoreItem): number {
  const raw = item.preview.layers_hint
  if (raw == null) return 2
  if (item.kind === 'theme' && (item.preview.scenes_hint ?? 0) > 1) {
    return Math.max(1, Math.ceil(raw / item.preview.scenes_hint!))
  }
  return raw
}

/**
 * A first score from the catalog's own numbers (no DOM, no measuring): what a card shows while
 * the real measurement waits its turn, and what render may call.
 */
export function estimateItemPerf(item: StoreItem): LocalPerfReport {
  const design = item.preview.design
  if (design) {
    // The catalog's `layers_hint` adds up every scene of a theme (35 for a five-scene pack);
    // the design itself says what one scene on air costs.
    const c = analyzeDesignComplexity(design)
    const layers = Math.max(1, c.layers)
    return scoreFromMetrics(
      1.2,
      Math.max(4, layers * 4),
      layers,
      c.videos,
      c.hasBlurOrFx || item.kind === 'plugin',
    )
  }
  const layers = estimatedLayersForSlimItem(item)
  return scoreFromMetrics(1.2, Math.max(4, layers * 4), layers, 0, item.kind === 'plugin')
}

/**
 * Benchmarks an item's real overlay/alert DOM & runtime cost in an offscreen hidden test host
 * on this computer. Returns cached result unless `force` is true.
 */
export function measureItemLocally(item: StoreItem, force = false): LocalPerfReport {
  const key = `${item.id}@${item.version}`
  if (!force) {
    const cached = CACHE.get(key)
    if (cached) return cached
  }

  let mountMs = 1.2
  // Only without a design is `layers_hint` a guess to start from: it adds up all of a theme's
  // scenes, so with a design it would put a floor of 4 nodes per hinted layer under the real count.
  const hasDesign = Boolean(item.preview.design)
  const estLayers = estimatedLayersForSlimItem(item)
  let nodeCount = hasDesign ? 4 : Math.max(4, estLayers * 4)
  let layerCount = hasDesign ? 1 : estLayers
  let videoCount = 0
  let hasBlurOrFx = item.kind === 'plugin'

  if (typeof document !== 'undefined' && typeof performance !== 'undefined') {
    const hidden = document.createElement('div')
    hidden.setAttribute('aria-hidden', 'true')
    hidden.dataset.storePerfHost = item.id
    hidden.style.cssText =
      'position:fixed;left:-99999px;top:-99999px;width:640px;height:360px;overflow:hidden;visibility:hidden;pointer-events:none;'
    document.body.appendChild(hidden)
    // The overlay is built inside a closed shadow root: its styles and nodes stay out of the
    // dashboard's.
    const inner = document.createElement('div')
    hidden.attachShadow({ mode: 'closed' }).appendChild(inner)

    let rt: OverlayRuntime | null = null
    let designAlertCleanup: (() => void) | null = null
    let t0 = performance.now()
    try {
      const design = item.preview.design
      if (design) {
        const complexity = analyzeDesignComplexity(design)
        layerCount = Math.max(1, complexity.layers)
        videoCount = complexity.videos
        hasBlurOrFx = complexity.hasBlurOrFx
        const ov = buildBenchOverlay(design)
        if (ov) {
          const frame: Parameters<OverlayRuntime['apply']>[0] = {
            v: 1,
            seq: 1,
            type: 'snapshot',
            data: {
              overlay: ov,
              state: { goals: [], labels: {}, viewers: {}, events: [], chat: [] },
            },
          }
          if (!warmedUp) {
            warmedUp = true
            const warm = createOverlay(document.createElement('div'), {
              audio: false,
              fit: 'contain',
              lowMotion: true,
            })
            warm.apply(frame)
            warm.destroy()
            t0 = performance.now()
          }
          rt = createOverlay(inner, { audio: false, fit: 'contain', lowMotion: true })
          rt.apply(frame)
          hidden.getBoundingClientRect()
          nodeCount = Math.max(nodeCount, inner.querySelectorAll('*').length)
        } else if (design.kind === 'alert') {
          const v = design.content.events.follow?.variations[0]
          if (v) {
            const built = buildDesignAlert(
              {
                alert_id: 'bench',
                event_id: 'bench',
                rule_id: 'bench',
                variation_id: v.id,
                kind: 'follow',
                platform: 'twitch',
                title: v.look.title,
                body: v.look.body,
                image: null,
                sound: null,
                volume: 0,
                duration_ms: v.look.duration_ms,
                layout: 'design',
                css: '',
                tts_text: null,
                tts_audio: null,
                test: true,
                design: {
                  design_id: design.id,
                  variation_id: v.id,
                  event_key: 'follow',
                  branded: false,
                  look: v.look,
                  title_parts: [{ text: 'AriLive just followed', hl: false }],
                  body_parts: [{ text: 'Ready to play!', hl: false }],
                },
              },
              { lowMotion: true },
            )
            inner.appendChild(built.host)
            built.start()
            designAlertCleanup = built.destroy
            hidden.getBoundingClientRect()
            const domRoot = built.host.shadowRoot ?? built.host
            nodeCount = Math.max(nodeCount, domRoot.querySelectorAll('*').length + 4)
          }
        }
      } else if (item.preview.custom_alert) {
        const ca = item.preview.custom_alert
        hasBlurOrFx =
          ca.css.includes('backdrop-filter') ||
          ca.css.includes('@keyframes') ||
          ca.css.includes('filter:')
        // The alert is untrusted: it is only read as data, in a document that is never shown
        // (a DOMParser document runs no script and loads nothing). Its HTML and CSS never go into
        // this page, where they would load pictures and frames and could style the dashboard.
        const doc = new DOMParser().parseFromString(ca.html, 'text/html')
        nodeCount = Math.max(4, doc.body.querySelectorAll('*').length)
        layerCount = Math.max(layerCount, doc.body.children.length)
        // The cost of its styling, counted from the text: rules, animations and filters.
        const rules = (ca.css.match(/\{/g) ?? []).length
        const animations = (ca.css.match(/@keyframes/g) ?? []).length
        nodeCount += Math.min(40, Math.floor(rules / 2) + animations * 2)
      }
      mountMs = Math.max(0.2, performance.now() - t0)
    } catch {
      mountMs = Math.max(0.5, performance.now() - t0)
    } finally {
      designAlertCleanup?.()
      rt?.destroy()
      hidden.remove()
    }
  }

  const report = scoreFromMetrics(mountMs, nodeCount, layerCount, videoCount, hasBlurOrFx)
  CACHE.set(key, report)
  return report
}

export function clearLocalPerfCache(): void {
  CACHE.clear()
  warmedUp = false
}
