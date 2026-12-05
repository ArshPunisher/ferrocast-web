// Ferrocast's own drawn characters for built-in alert designs (API.md §4 Designs,
// `media.kind: "graphic"`). One id picks one drawing; the alert's event key picks what it
// does. Everything is created SVG/HTML nodes (no HTML strings); colours come from the
// alert's `--hl` and `--accent`, and motion from styles/design-graphics.css.

import { isGraphicId } from '@ferrocast/api/design'
import type { GraphicId } from '@ferrocast/api/types'
import graphicsCss from '../../styles/design-graphics.css?inline'
import { div, uid } from './dom'
import { graphicEvent } from './events'
import { sparkGraphic, type SparkGraphicId } from './spark-graphics'
import { sparkyGraphic, type SparkyGraphicId } from './sparky-graphics'
import { sparkyKeyframes } from './sparky-keys'

export { graphicEvent }
export type { GraphicEvent } from './events'

/** The id a look names, when it is one of ours (anything else draws the event icon). */
export function graphicOf(look: {
  media?: { kind?: unknown; graphic?: unknown }
}): GraphicId | null {
  return look.media?.kind === 'graphic' && isGraphicId(look.media.graphic)
    ? look.media.graphic
    : null
}

/** The stylesheet for a character: the shared rules, plus Sparky's generated keyframes. */
export function graphicStyles(id: GraphicId): string {
  return id.startsWith('sparky-') ? `${graphicsCss}\n${sparkyKeyframes()}` : graphicsCss
}

/** The character, ready to put into the alert's picture slot. Starts still (see `.on`). */
export function buildGraphic(id: GraphicId, eventKey: unknown): HTMLElement {
  const event = graphicEvent(eventKey)
  const p = `${uid()}-`
  const art = id.startsWith('sparky-')
    ? sparkyGraphic(id as SparkyGraphicId, event, p)
    : sparkGraphic(id as SparkGraphicId, event, p)
  const root = div('fa-graphic', art)
  root.dataset.g = id
  root.dataset.event = event
  return root
}
