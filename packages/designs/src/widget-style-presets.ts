// Lightweight widget style preset maps extracted from the three core built-in themes so
// non-demo bundles (stage editor, inspector, overlay renderer) do not drag full theme designs into
// the client JS chunk.

import type { WidgetStyle } from '@ferrocast/api'

export type WidgetStylePresetMap = Readonly<{
  viewers: WidgetStyle
  goal: WidgetStyle
  label: WidgetStyle
  chat: WidgetStyle
  events: WidgetStyle
}>

function makePresetMap(
  base: WidgetStyle,
  overrides: {
    viewers: Partial<WidgetStyle>
    goal: Partial<WidgetStyle>
    label: Partial<WidgetStyle>
    chat: Partial<WidgetStyle>
    events: Partial<WidgetStyle>
  },
): WidgetStylePresetMap {
  return {
    viewers: { ...base, ...overrides.viewers },
    goal: { ...base, ...overrides.goal },
    label: { ...base, ...overrides.label },
    chat: { ...base, ...overrides.chat },
    events: { ...base, ...overrides.events },
  }
}

export const CLEAN_GLASS_WIDGET_STYLES: WidgetStylePresetMap = makePresetMap(
  {
    variant: 'clean_glass',
    accent: '#0369a1',
    text: '#0f172a',
    muted: '#334155',
    background: '#f8fafce6',
    radius: 16,
    font: 'Hanken Grotesk',
  },
  {
    viewers: { radius: 32 },
    goal: { track: '#0f172a1a', radius: 16 },
    label: { radius: 14 },
    chat: { radius: 18 },
    events: { muted: '#0f172a', radius: 16 },
  },
)

export const SOLID_MINIMAL_WIDGET_STYLES: WidgetStylePresetMap = makePresetMap(
  {
    variant: 'solid_minimal',
    accent: '#33d4ff',
    text: '#f8fafc',
    muted: '#cbd5e1',
    background: '#11141aed',
    radius: 14,
    font: 'Hanken Grotesk',
  },
  {
    viewers: { radius: 12 },
    goal: { track: '#ffffff1a', radius: 14 },
    label: { radius: 14 },
    chat: { radius: 16 },
    events: { muted: '#33d4ff', radius: 16 },
  },
)

export const BOLD_STREAMER_WIDGET_STYLES: WidgetStylePresetMap = makePresetMap(
  {
    variant: 'bold_streamer',
    accent: '#ff9a1f',
    text: '#ffffff',
    muted: '#ffb347',
    background: '#0d0f14f0',
    radius: 10,
    font: 'Bricolage Grotesque',
  },
  {
    viewers: { radius: 10 },
    goal: { track: '#ffffff1f', radius: 10 },
    label: { font: 'Hanken Grotesk', radius: 10 },
    chat: { font: 'Hanken Grotesk', radius: 10 },
    events: { font: 'Hanken Grotesk', radius: 10 },
  },
)
