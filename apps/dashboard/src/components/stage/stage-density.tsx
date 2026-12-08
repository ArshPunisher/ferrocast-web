import { createContext, useContext, useState, type ReactNode } from 'react'
import { cx } from '@ferrocast/ui'

export type StageBarDensity = 'full' | 'compact' | 'stacked'

interface StageBarDensityContextValue {
  density: StageBarDensity
  setDensity?: (density: StageBarDensity) => void
}

/**
 * Fallback density used only when layout measurement is unavailable (e.g. jsdom unit tests
 * before layout or while hidden). In real browsers ResizeObserver + DOM measurement overrides it.
 */
export function readFallbackStageBarDensity(): StageBarDensity {
  if (typeof window === 'undefined') return 'full'
  const w = window.innerWidth
  if (!(w > 0)) return 'full'
  if (w < 640) return 'stacked'
  if (w < 960) return 'compact'
  return 'full'
}

export const StageBarDensityContext = createContext<StageBarDensityContextValue | null>(null)

export function StageBarDensityProvider({
  initialDensity,
  children,
}: {
  initialDensity?: StageBarDensity | undefined
  children: ReactNode
}) {
  const [density, setDensity] = useState<StageBarDensity>(
    () => initialDensity ?? readFallbackStageBarDensity(),
  )
  return (
    <StageBarDensityContext.Provider value={{ density, setDensity }}>
      {children}
    </StageBarDensityContext.Provider>
  )
}

export function useStageBarDensity(): StageBarDensity {
  const ctx = useContext(StageBarDensityContext)
  return ctx ? ctx.density : readFallbackStageBarDensity()
}

export function useStageBarDensityControl(): StageBarDensityContextValue {
  const ctx = useContext(StageBarDensityContext)
  return ctx ?? { density: readFallbackStageBarDensity() }
}

export const STAGE_VIEW_TOGGLE_BASE = cx(
  'fc-press relative inline-flex h-[30px] shrink-0 items-center justify-center text-[12.5px] font-medium whitespace-nowrap select-none transition-colors focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
)
