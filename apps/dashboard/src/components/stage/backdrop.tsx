import { useId, type CSSProperties } from 'react'

export type CanvasBackdropId = 'mixed' | 'bright' | 'dark' | 'checker'

export interface CanvasBackdropOption {
  readonly id: CanvasBackdropId
  readonly label: string
}

export const CANVAS_BACKDROPS: readonly CanvasBackdropOption[] = [
  { id: 'mixed', label: 'Mixed arena' },
  { id: 'bright', label: 'Bright snow' },
  { id: 'dark', label: 'Dark night' },
  { id: 'checker', label: 'Checker' },
] as const

export const DEFAULT_CANVAS_BACKDROP: CanvasBackdropId = 'mixed'
export const CANVAS_BACKDROP_STORAGE_KEY = 'fc-stage-canvas-backdrop'

const VALID_BACKDROPS = new Set<string>(CANVAS_BACKDROPS.map((b) => b.id))

export function isCanvasBackdropId(value: unknown): value is CanvasBackdropId {
  return typeof value === 'string' && VALID_BACKDROPS.has(value)
}

export function readStoredBackdrop(): CanvasBackdropId {
  try {
    const raw = window.localStorage.getItem(CANVAS_BACKDROP_STORAGE_KEY)
    return isCanvasBackdropId(raw) ? raw : DEFAULT_CANVAS_BACKDROP
  } catch {
    return DEFAULT_CANVAS_BACKDROP
  }
}

export function writeStoredBackdrop(backdrop: CanvasBackdropId): void {
  try {
    window.localStorage.setItem(CANVAS_BACKDROP_STORAGE_KEY, backdrop)
  } catch {
    // Ignore storage quota or private-mode restrictions; editor keeps in-memory state.
  }
}

interface MountainPalette {
  sky: string
  back: readonly [string, string]
  mid: readonly [string, string]
  front: readonly [string, string]
  gridLine: string
}

const MOUNTAIN_PALETTES: Readonly<Record<Exclude<CanvasBackdropId, 'checker'>, MountainPalette>> = {
  mixed: {
    sky: [
      'radial-gradient(66% 52% at 70% 34%, rgb(255 190 132 / 0.28), transparent 72%)',
      'radial-gradient(54% 44% at 24% 26%, rgb(95 168 255 / 0.22), transparent 70%)',
      'linear-gradient(162deg, #1d2942 0%, #3a496d 38%, #6d586e 72%, #262e42 100%)',
    ].join(', '),
    back: ['#38486c', '#232c45'],
    mid: ['#273452', '#171f33'],
    front: ['#171f34', '#0e1422'],
    gridLine: 'rgb(255 255 255 / 0.06)',
  },
  bright: {
    sky: [
      'radial-gradient(64% 52% at 32% 24%, rgb(255 255 255 / 0.78), transparent 72%)',
      'radial-gradient(58% 48% at 76% 36%, rgb(186 218 248 / 0.45), transparent 72%)',
      'linear-gradient(168deg, #d7e7f7 0%, #eaf3fc 46%, #f8fbff 82%, #cedfef 100%)',
    ].join(', '),
    back: ['#bfd4ea', '#aac2dc'],
    mid: ['#9fb9d4', '#8ba8c8'],
    front: ['#82a0c0', '#6d8cb0'],
    gridLine: 'rgb(15 23 42 / 0.07)',
  },
  dark: {
    sky: [
      'radial-gradient(58% 46% at 72% 24%, rgb(95 220 255 / 0.14), transparent 72%)',
      'radial-gradient(48% 40% at 24% 32%, rgb(138 110 255 / 0.10), transparent 70%)',
      'linear-gradient(166deg, #070b14 0%, #0e1629 45%, #16233e 82%, #080c17 100%)',
    ].join(', '),
    back: ['#17223d', '#0f1629'],
    mid: ['#11192f', '#0a101f'],
    front: ['#0b101f', '#050811'],
    gridLine: 'rgb(255 255 255 / 0.05)',
  },
}

const CHECKER_STYLE: CSSProperties = {
  backgroundImage:
    'repeating-conic-gradient(var(--fc-surface-2) 0% 25%, var(--fc-surface-1) 0% 50%)',
  backgroundSize: '24px 24px',
}

/**
 * Pure CSS/SVG backdrop rendered behind widgets inside the editor canvas only.
 * Never persisted in overlay data or transmitted to OBS.
 */
export function CanvasBackdropLayer({
  backdrop,
  showGrid,
}: {
  backdrop: CanvasBackdropId
  showGrid: boolean
}) {
  const rawId = useId()
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '')

  if (backdrop === 'checker') {
    return (
      <div
        aria-hidden="true"
        data-backdrop-layer="checker"
        className="pointer-events-none absolute inset-0"
        style={
          showGrid
            ? CHECKER_STYLE
            : {
                backgroundColor: 'var(--fc-surface-1)',
              }
        }
      />
    )
  }

  const palette = MOUNTAIN_PALETTES[backdrop]
  const backGradId = `fc-mtn-back-${safeId}`
  const midGradId = `fc-mtn-mid-${safeId}`
  const frontGradId = `fc-mtn-front-${safeId}`

  return (
    <div
      aria-hidden="true"
      data-backdrop-layer={backdrop}
      className="pointer-events-none absolute inset-0 overflow-hidden"
      style={{ backgroundImage: palette.sky }}
    >
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id={backGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.back[0]} stopOpacity="0.82" />
            <stop offset="100%" stopColor={palette.back[1]} stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id={midGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.mid[0]} stopOpacity="0.9" />
            <stop offset="100%" stopColor={palette.mid[1]} stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id={frontGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={palette.front[0]} stopOpacity="0.96" />
            <stop offset="100%" stopColor={palette.front[1]} stopOpacity="1" />
          </linearGradient>
        </defs>
        <path
          d="M0 735 Q 240 605 495 660 T 1010 615 Q 1340 535 1645 635 T 1920 595 L 1920 1080 L 0 1080 Z"
          fill={`url(#${backGradId})`}
        />
        <path
          d="M0 825 Q 320 690 660 765 T 1280 715 Q 1605 645 1920 755 L 1920 1080 L 0 1080 Z"
          fill={`url(#${midGradId})`}
        />
        <path
          d="M0 915 Q 390 815 840 875 T 1520 845 Q 1740 815 1920 865 L 1920 1080 L 0 1080 Z"
          fill={`url(#${frontGradId})`}
        />
      </svg>

      {showGrid && (
        <div
          data-backdrop-grid="true"
          className="absolute inset-0"
          style={{
            backgroundImage: `linear-gradient(to right, ${palette.gridLine} 1px, transparent 1px), linear-gradient(to bottom, ${palette.gridLine} 1px, transparent 1px)`,
            backgroundSize: '24px 24px',
          }}
        />
      )}
    </div>
  )
}
