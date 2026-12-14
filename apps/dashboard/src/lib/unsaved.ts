import { useCallback, useEffect, useRef, useState } from 'react'
import { leaveTo, setLeaveGuard } from './router'

/** Warns before the tab closes or reloads while an editor has unsaved changes. */
export function useUnsavedWarning(dirty: boolean): void {
  useEffect(() => {
    if (!dirty) return
    const on = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', on)
    return () => window.removeEventListener('beforeunload', on)
  }, [dirty])
}

/**
 * Also stops in-app navigation (sidebar links, Back) while `dirty`, so an editor can ask
 * Save / Discard / Stay. `pending` is where the reader wanted to go; `leave()` goes there,
 * `stay()` forgets it.
 */
export function useLeaveGuard(dirty: boolean): {
  pending: string | null
  promptOpen: boolean
  ask: (action: () => void) => boolean
  stay: () => void
  leave: () => void
} {
  useUnsavedWarning(dirty)
  const [pending, setPending] = useState<string | null>(null)
  const [actionPending, setActionPending] = useState(false)
  const pendingRef = useRef(pending)
  pendingRef.current = pending
  const actionRef = useRef<(() => void) | null>(null)
  useEffect(() => {
    if (!dirty) return
    return setLeaveGuard((to) => {
      actionRef.current = null
      setActionPending(false)
      setPending(to)
      return true
    })
  }, [dirty])
  const ask = useCallback(
    (action: () => void) => {
      if (!dirty) return false
      actionRef.current = action
      setPending(null)
      setActionPending(true)
      return true
    },
    [dirty],
  )
  const stay = useCallback(() => {
    setPending(null)
    setActionPending(false)
    actionRef.current = null
  }, [])
  const leave = useCallback(() => {
    const to = pendingRef.current
    const fn = actionRef.current
    setPending(null)
    setActionPending(false)
    actionRef.current = null
    if (fn) fn()
    else if (to !== null) leaveTo(to)
  }, [])
  return { pending, promptOpen: pending !== null || actionPending, ask, stay, leave }
}
