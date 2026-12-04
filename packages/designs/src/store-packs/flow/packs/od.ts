import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { orbitDriftMedia } from '../media/orbit-drift'
import type { FlowPackSpec } from '../types'

/** Orbit Drift: Sci-fi space. */
export const ORBIT_DRIFT: FlowPackSpec = {
  id: 'orbit-drift',
  name: 'Orbit Drift',
  description:
    'Sci-fi space overlay: HALO-7, a violet-teal ringed planet, a glowing tiny moon, a small satellite probe riding t. Moving scenes and alerts.',
  tags: { style: 'tech', motion: 'smooth' },
  palette: {
    bg: '#070b1f',
    text: '#f2f6ff',
    muted: '#d6dae4',
    accent: '#2ef2c9',
    accent2: '#8f78ff',
    panel: '#070b1fe6',
  },
  fonts: { display: 'Michroma', body: 'Exo 2' },
  title: {
    textAnim: 'glow',
    weight: 700,
    letterSpacing: 0.06,
    uppercase: true,
    shadow: 'glow',
    outline: 3,
    outlineColor: '#070b1f',
  },
  copy: {
    starting_soon: ['Launch soon', 'Drifting into orbit.'],
    brb: ['Holding orbit', 'Back shortly.'],
    ending: ['Signal ends', 'Thanks for watching.'],
  },
  media: {
    loop: orbitDriftMedia.loop,
    scenes: orbitDriftMedia.scenes,
    alert: orbitDriftMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 1 0 20 2;t 1 3 12 3;S 1 8 14 8',
    brb: 'T 1 0 20 2;t 1 3 12 3',
    end: 'T 1 0 20 2;t 1 3 12 3',
    chat: 'G 8 7 31 8;H 0 5 7 8;C 9 0 31 6',
    game: 'B 0 8 20 8;G 0 0 31 8;C 22 5 31 8;E 28 0 31 2',
    alert: 'A 1 1 19 3',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('zoom', 'black_hole', 'decode', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: true,
    letterSpacing: 0.06,
    shadow: 'glow',
    plate: '#070b1f',
    mediaSize: 240,
    sound: 'halo',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} entered orbit',
    followBody: 'Rings aligned.',
  },
}
