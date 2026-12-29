import { useEffect, useRef, type RefObject } from 'react'

/** A wheel listener that may stop the page from scrolling or zooming: React's own cannot. */
export function useWheel(ref: RefObject<HTMLElement | null>, onWheel: (e: WheelEvent) => void) {
  const latest = useRef(onWheel)
  useEffect(() => {
    latest.current = onWheel
  })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const listener = (e: WheelEvent) => latest.current(e)
    el.addEventListener('wheel', listener, { passive: false })
    return () => el.removeEventListener('wheel', listener)
  }, [ref])
}
