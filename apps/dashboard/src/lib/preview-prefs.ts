// The editor preview's remembered choices, per person on this PC: which backdrop it sits on,
// and whether edits play the alert again on their own (Live) or only when asked (Play once).

import type { Scene } from '../components/design/DesignStage'

const SCENE_KEY = 'fc.previewScene'
const MODE_KEY = 'fc.previewMode'
const SCENES: readonly Scene[] = ['game', 'light', 'checker', 'colour']

export type PreviewMode = 'live' | 'once'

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

export function readPreviewScene(): Scene {
  const v = read(SCENE_KEY)
  return SCENES.find((s) => s === v) ?? 'colour'
}
export const savePreviewScene = (s: Scene): void => write(SCENE_KEY, s)

export function readPreviewMode(): PreviewMode {
  return read(MODE_KEY) === 'once' ? 'once' : 'live'
}
export const savePreviewMode = (m: PreviewMode): void => write(MODE_KEY, m)
