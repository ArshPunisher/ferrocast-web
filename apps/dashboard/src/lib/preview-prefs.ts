// The editor preview's remembered choices, per person on this PC: which backdrop it sits on
// (sharing the scene editor's storage key for mountain/checker backdrops), and whether edits
// play the alert again on their own (Live) or only when asked (Play once).

import {
  CANVAS_BACKDROP_STORAGE_KEY,
  isCanvasBackdropId,
  writeStoredBackdrop,
  type CanvasBackdropId,
} from '../components/stage/backdrop'
import type { Scene } from '../components/design/DesignStage'

const SCENE_KEY = 'fc.previewScene'
const MODE_KEY = 'fc.previewMode'

export const DEFAULT_PREVIEW_SCENE: CanvasBackdropId = 'bright'

export type PreviewMode = 'live' | 'once'

const LEGACY_SCENES: Readonly<Record<string, CanvasBackdropId>> = {
  game: 'mixed',
  light: 'bright',
  checker: 'checker',
}

/** Normalizes a `Scene` (including legacy `game` / `light`) to a shared canvas backdrop or `'colour'`. */
export function normalizePreviewScene(
  scene: Scene | string | null | undefined,
): CanvasBackdropId | 'colour' {
  if (scene === 'colour') return 'colour'
  if (isCanvasBackdropId(scene)) return scene
  if (typeof scene === 'string' && Object.hasOwn(LEGACY_SCENES, scene)) {
    return LEGACY_SCENES[scene]!
  }
  return DEFAULT_PREVIEW_SCENE
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function write(key: string, v: string): void {
  try {
    localStorage.setItem(key, v)
  } catch {
    // private window: the choice lasts this visit
  }
}
function remove(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // private window: the choice lasts this visit
  }
}

export function readPreviewScene(): Scene {
  const alertPick = read(SCENE_KEY)
  if (alertPick === 'colour') return 'colour'

  const stagePick = read(CANVAS_BACKDROP_STORAGE_KEY)
  if (isCanvasBackdropId(stagePick)) return stagePick

  if (alertPick && Object.hasOwn(LEGACY_SCENES, alertPick)) {
    return LEGACY_SCENES[alertPick]!
  }
  return DEFAULT_PREVIEW_SCENE
}

export function savePreviewScene(s: Scene): void {
  const normalized = normalizePreviewScene(s)
  if (normalized === 'colour') {
    write(SCENE_KEY, 'colour')
    return
  }
  writeStoredBackdrop(normalized)
  remove(SCENE_KEY)
}

export function readPreviewMode(): PreviewMode {
  return read(MODE_KEY) === 'once' ? 'once' : 'live'
}
export const savePreviewMode = (m: PreviewMode): void => write(MODE_KEY, m)
