import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { cx } from '@ferrocast/ui'

export type StageBarDensity = 'full' | 'compact' | 'stacked'

interface StageBarDensityContextValue {
  density: StageBarDensity
  setDensity?: (density: StageBarDensity) => void
  frozen?: boolean
  acquireFreeze?: (id: string) => void
  releaseFreeze?: (id: string) => void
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
  const freezeIdsRef = useRef<Set<string>>(new Set())
  const [frozen, setFrozen] = useState(false)

  const acquireFreeze = useCallback((id: string) => {
    if (!freezeIdsRef.current.has(id)) {
      freezeIdsRef.current.add(id)
      setFrozen(true)
    }
  }, [])

  const releaseFreeze = useCallback((id: string) => {
    if (freezeIdsRef.current.delete(id)) {
      setFrozen(freezeIdsRef.current.size > 0)
    }
  }, [])

  const value = useMemo<StageBarDensityContextValue>(
    () => ({ density, setDensity, frozen, acquireFreeze, releaseFreeze }),
    [density, frozen, acquireFreeze, releaseFreeze],
  )

  return <StageBarDensityContext.Provider value={value}>{children}</StageBarDensityContext.Provider>
}

export function useStageBarDensity(): StageBarDensity {
  const ctx = useContext(StageBarDensityContext)
  return ctx ? ctx.density : readFallbackStageBarDensity()
}

export function useStageBarDensityControl(): StageBarDensityContextValue {
  const ctx = useContext(StageBarDensityContext)
  return ctx ?? { density: readFallbackStageBarDensity() }
}

/**
 * Freezes automatic Stage bar density transitions while `active` is true (e.g. while a menu,
 * popover, or modal dialog is open) so triggers and anchors never unmount mid-interaction.
 */
export function useStageBarDensityFreeze(active: boolean): void {
  const id = useId()
  const { acquireFreeze, releaseFreeze } = useStageBarDensityControl()
  useEffect(() => {
    if (!active || !acquireFreeze || !releaseFreeze) return
    acquireFreeze(id)
    return () => releaseFreeze(id)
  }, [active, id, acquireFreeze, releaseFreeze])
}

export const STAGE_VIEW_TOGGLE_BASE = cx(
  'fc-press relative inline-flex h-[30px] shrink-0 items-center justify-center text-[12.5px] font-medium whitespace-nowrap select-none transition-colors focus-visible:z-10 focus-visible:shadow-[var(--fc-focus)] focus-visible:outline-none',
)
