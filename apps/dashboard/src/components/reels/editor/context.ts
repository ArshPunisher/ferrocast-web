// What every part of the editor shares. The shell (`index.tsx`) makes it once per reel.

import { createContext, useContext } from 'react'
import type { ReelsApi } from '@ferrocast/api'
import type { SourceSize } from './../core/ops'
import type { MediaPeaks } from './../core/silence'
import type { ReelStore } from './../core/store'
import type { ReelClock } from './../player'

export interface EditorContext {
  api: ReelsApi
  reelId: string
  /** The document, history, selection and saving. Change the document only through `apply`. */
  store: ReelStore
  /** The one playhead. The shell mirrors it to `store.setPlayhead`. */
  clock: ReelClock
  /** Picture sizes by media id, from the proxies (`GET /reels/{id}/proxy`). */
  sizes: Readonly<Record<string, SourceSize>>
  /** Goes up each time the preview copies are ready or made again. */
  copies: number
  /** Waveforms by media id, 0 to 1; missing while they load. */
  peaks: Readonly<Record<string, MediaPeaks>>
  /** What the streamer's own files are called, by file id. */
  names: Readonly<Record<string, string>>
  /** Says a plain sentence, for an edit that couldn't be done. */
  say: (message: string) => void
}

const Context = createContext<EditorContext | null>(null)

export const EditorProvider = Context.Provider

export function useEditor(): EditorContext {
  const c = useContext(Context)
  if (!c) throw new Error('useEditor needs an EditorProvider')
  return c
}
