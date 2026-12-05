import type { Design } from '@ferrocast/api'

/** The kind a built-in design is filed under: small scenes (a rotator, a countdown) sit with widgets. */
export function galleryTab(d: Design): 'themes' | 'alerts' | 'widgets' {
  if (d.kind === 'scene') return d.content.width < 1280 ? 'widgets' : 'themes'
  return d.kind === 'theme' ? 'themes' : d.kind === 'alert' ? 'alerts' : 'widgets'
}
