import { useState } from 'react'

const KEY = 'fc.previewSound'

/**
 * The editor preview's sound switch, shared by every editor screen: on unless the streamer
 * muted it last time, and remembered. (The classic editor started muted every time, so a
 * sound picked in it was never heard.)
 */
export function usePreviewSound(): [boolean, (f: (v: boolean) => boolean) => void] {
  const [sound, setSoundState] = useState(() => {
    try {
      return localStorage.getItem(KEY) !== '0'
    } catch {
      return true
    }
  })
  const setSound = (f: (v: boolean) => boolean) =>
    setSoundState((v) => {
      const next = f(v)
      try {
        localStorage.setItem(KEY, next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  return [sound, setSound]
}
