import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { obsidianGiltMedia } from '../media/obsidian-gilt'
import type { FlowPackSpec } from '../types'

/** Obsidian Gilt: Minimal luxury / gold. */
export const OBSIDIAN_GILT: FlowPackSpec = {
  id: 'obsidian-gilt',
  name: 'Obsidian Gilt',
  description:
    'Gold overlay: GILT KNOT, two thin interlocking gold rings forming a knot-crest, brushed-gold finish, bla. Moving scenes and alerts.',
  tags: { style: 'minimal', motion: 'smooth' },
  palette: {
    bg: '#0b0b0c',
    text: '#f8f4ea',
    muted: '#dcd8cf',
    accent: '#d4af37',
    accent2: '#f3e5ab',
    panel: '#0b0b0ce6',
  },
  fonts: { display: 'Playfair Display', body: 'Italiana' },
  title: {
    effect: 'gradient',
    color2: '#f3e5ab',
    textAnim: 'glow',
    weight: 700,
    letterSpacing: 0.08,
    uppercase: false,
    shadow: 'glow',
  },
  copy: {
    starting_soon: ['Begins shortly', 'Please be seated.'],
    brb: ['A brief intermission', 'We return shortly.'],
    ending: ['Thank you', 'Until next time.'],
  },
  media: {
    loop: obsidianGiltMedia.loop,
    scenes: obsidianGiltMedia.scenes,
    alert: obsidianGiltMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 5 4 26 5;t 9 6 22 6;S 11 7 20 7',
    brb: 'T 6 5 25 6;t 6 7 25 7',
    end: 'T 4 5 27 6;t 8 7 23 7',
    chat: 'G 0 0 7 8;H 8 7 27 8;C 8 1 27 6;S 1 8 6 8',
    game: 'F 0 0 24 8;F 18 0 31 6;G 2 1 29 7;C 25 7 31 8;E 14 0 17 0',
    alert: 'A 5 5 26 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('flip', 'fade', 'glow', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.08,
    shadow: 'glow',
    plate: '#0b0b0c',
    mediaSize: 240,
    sound: 'halo',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} has arrived',
    followBody: 'Welcome.',
  },
}
