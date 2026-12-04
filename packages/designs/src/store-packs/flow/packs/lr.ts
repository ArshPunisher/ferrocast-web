import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { lanternReefMedia } from '../media/lantern-reef'
import type { FlowPackSpec } from '../types'

/** Lantern Reef: Underwater. */
export const LANTERN_REEF: FlowPackSpec = {
  id: 'lantern-reef',
  name: 'Lantern Reef',
  description:
    'Underwater overlay: a translucent jellyfish lantern with a cyan glow, long ribbon tentacles, a thin chain abov. Moving scenes and alerts.',
  tags: { style: 'playful', motion: 'bouncy' },
  palette: {
    bg: '#03202e',
    text: '#e6ffff',
    muted: '#cbe4e6',
    accent: '#26d0ce',
    accent2: '#ff6f61',
    panel: '#03202ee6',
  },
  fonts: { display: 'Lilita One', body: 'Nunito' },
  title: {
    textAnim: 'bounce',
    weight: 700,
    letterSpacing: 0.02,
    uppercase: false,
    shadow: 'soft',
    outline: 3,
    outlineColor: '#03202e',
  },
  copy: {
    starting_soon: ['Diving in soon', 'Bubbles on the way.'],
    brb: ['Back in a bubble', 'Floating a moment.'],
    ending: ['Surfacing', 'Thanks for diving.'],
  },
  media: {
    loop: lanternReefMedia.loop,
    scenes: lanternReefMedia.scenes,
    alert: lanternReefMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 2 1 19 3;t 2 4 19 4;S 0 8 31 8',
    brb: 'T 1 7 30 8',
    end: 'T 2 1 19 3;t 2 4 19 4;S 2 8 20 8',
    chat: 'G 19 0 31 3;H 20 4 31 8;C 2 1 18 7',
    game: 'B 0 7 24 8;G 0 0 31 6;C 1 0 8 4;E 25 5 31 8',
    alert: 'A 4 5 22 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('pop', 'lift', 'wave', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.02,
    shadow: 'soft',
    plate: '#03202e',
    mediaSize: 240,
    sound: 'droplet',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} joined the reef',
    followBody: 'Bubbles everywhere.',
  },
}
