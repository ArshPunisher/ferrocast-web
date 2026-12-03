import { motion } from '../../../kit'
import { vectorOpsMedia } from '../media/vector-ops'
import type { FlowPackSpec } from '../types'

/** Vector Ops: a red-visored helmet over a night city, ink splatter and embers. */
/** The clip is see-through: no frame or clipping round it, and it keeps its 1000:720 shape. */
const ALERT_CSS =
  '.fa .fa-media{width:calc(var(--ms) * 1.39);box-shadow:none;border-radius:0;overflow:visible;}.fa .fa-media video{object-fit:contain;}'

export const VECTOR_OPS: FlowPackSpec = {
  id: 'vector-ops',
  name: 'Vector Ops',
  description:
    'Tactical helmet with a glowing red visor over a smoky night city, in red ink and off-white. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#0b0b0e',
    text: '#f3efe6',
    muted: '#d4cdbf',
    accent: '#ff4655',
    accent2: '#ff8a94',
    panel: '#0b0b0ee6',
  },
  fonts: { display: 'Anton', body: 'Oswald' },
  title: {
    effect: 'gradient',
    color2: '#ff4655',
    textAnim: 'cascade',
    weight: 400,
    letterSpacing: 0.04,
    shadow: 'hard',
  },
  copy: {
    starting_soon: ['Stream starting', 'Get ready. Stay connected.'],
    brb: ['Be right back', 'Stand by for the next drop.'],
    ending: ['Stream ended', 'Thanks for watching.'],
  },
  media: {
    loop: vectorOpsMedia.loop,
    scenes: vectorOpsMedia.scenes,
    alert: vectorOpsMedia.alert,
  },
  shade: { starting_soon: 0.18, brb: 0.5, ending: 0.62, just_chatting: 0.55 },
  layout: {
    start: 'T 14 1 29 3;t 14 4 29 4;R 17 5 26 6;S 14 8 29 8',
    brb: 'T 14 2 29 4;t 14 5 29 5;S 14 8 29 8',
    end: 'T 14 2 29 4;t 14 5 29 5;S 14 8 29 8',
    chat: 'G 0 0 10 8;C 12 1 30 5;H 12 6 31 8;S 0 8 10 8',
    game: 'B 0 8 31 8;E 0 0 6 0;R 24 0 31 0;S 8 8 23 8;C 24 6 31 8',
    alert: 'A 7 5 24 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('slam', 'slide_right', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 400,
    uppercase: true,
    letterSpacing: 0.04,
    shadow: 'hard',
    plate: '#000000',
    mediaSize: 250,
    css: ALERT_CSS,
    sound: 'ember',
    followTitle: '{name} joined the squad',
    followBody: 'Welcome in.',
  },
}
