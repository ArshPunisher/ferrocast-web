// The owner removed every built-in alert design except the eight Sparky and Spark characters (6 Dec, item 30: first the generic icon-tile ones, then the rest). Their ids are gone from
// the catalogue for good: an id never comes back with different content (the engine and the cloud
// map a saved choice of one of these to Sparky, see crates/engine designs_tests). The list below
// is the exact set that was removed (47); a theme that used one now ships with Sparky peeks.

import { describe, expect, it } from 'vitest'
import { BUILTINS, DEFAULT_ALERT_ID } from '../src'

export const REMOVED_ALERT_DESIGNS = [
  'builtin.molten-plate',
  'builtin.neon-sign',
  'builtin.comic-burst',
  'builtin.glass-card',
  'builtin.pixel-arcade',
  'builtin.esports-banner',
  'builtin.synthwave-chrome',
  'builtin.overclock-hud',
  'builtin.chai-steam',
  'builtin.doodle-note',
  'builtin.prism-holo',
  'builtin.confetti-pop',
  'builtin.chrome-pop',
  'builtin.neon-kanban',
  'builtin.studio-caption',
  'builtin.chalk-menu',
  'builtin.abyss-glow',
  'builtin.brutal-stamp',
  'builtin.cabin-window',
  'builtin.canopy-leaf',
  'builtin.cricket-sixer',
  'builtin.diya-glow',
  'builtin.gilded-deco',
  'builtin.glitch-slice',
  'builtin.holi-splash',
  'builtin.ink-brush',
  'builtin.lofi-cassette',
  'builtin.lower-third',
  'builtin.marquee-bulbs',
  'builtin.midnight-howl',
  'builtin.minimal-lines',
  'builtin.mochi-sticker',
  'builtin.orbit-ring',
  'builtin.paper-collage',
  'builtin.pit-board',
  'builtin.polaroid-snap',
  'builtin.quest-dialog',
  'builtin.quest-scroll',
  'builtin.rewind-vhs',
  'builtin.sakura-petal',
  'builtin.scoreboard-flash',
  'builtin.snowfall-ribbon',
  'builtin.speech-bubble',
  'builtin.terminal-boot',
  'builtin.ticket-stub',
  'builtin.trophy-gold',
  'builtin.vanguard-strike',
] as const

describe('removed alert designs', () => {
  it('none of them is in the catalogue', () => {
    const ids = new Set(BUILTINS.map((d) => d.id))
    expect(REMOVED_ALERT_DESIGNS.filter((id) => ids.has(id))).toEqual([])
  })

  it('the built-in themes that used one now pair with the default alert design', () => {
    const stale = BUILTINS.filter(
      (d) =>
        d.kind === 'theme' &&
        d.content.alert_design &&
        (REMOVED_ALERT_DESIGNS as readonly string[]).includes(d.content.alert_design),
    )
    expect(stale.map((d) => d.id)).toEqual([])
    expect(BUILTINS.some((d) => d.id === DEFAULT_ALERT_ID)).toBe(true)
  })
})

describe('what is left', () => {
  it('the built-in alert designs are exactly the eight characters', () => {
    const alerts = BUILTINS.filter((d) => d.kind === 'alert').map((d) => d.id)
    expect(alerts.sort()).toEqual(
      [
        'builtin.spark-buddy',
        'builtin.spark-burst',
        'builtin.spark-glow',
        'builtin.spark-snap',
        'builtin.sparky-cheers',
        'builtin.sparky-peeks',
        'builtin.sparky-presents',
        'builtin.sparky-reacts',
      ].sort(),
    )
    expect(REMOVED_ALERT_DESIGNS).toHaveLength(47)
  })
})
