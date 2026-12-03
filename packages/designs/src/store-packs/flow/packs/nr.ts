import { motion } from '../../../kit'
import { nightRavenMedia } from '../media/night-raven'
import type { FlowPackSpec } from '../types'

/** Night Raven: a raven in teal and violet spray over rainy rooftops and lightning. */
/** The clip is see-through: no frame or clipping round it, and it keeps its 1000:720 shape. */
const ALERT_CSS =
  '.fa .fa-media{width:calc(var(--ms) * 1.39);box-shadow:none;border-radius:0;overflow:visible;}.fa .fa-media video{object-fit:contain;}'

export const NIGHT_RAVEN: FlowPackSpec = {
  id: 'night-raven',
  name: 'Night Raven',
  description:
    'A raven in teal and violet spray paint over rainy rooftops and distant lightning. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#070a10',
    text: '#e9fffb',
    muted: '#a9dcd5',
    accent: '#2ef2dc',
    accent2: '#b57bff',
    panel: '#070a10e6',
  },
  fonts: { display: 'Cinzel', body: 'Oswald' },
  title: {
    effect: 'gradient',
    color2: '#b57bff',
    textAnim: 'cascade',
    weight: 800,
    letterSpacing: 0.06,
    shadow: 'glow',
    outline: 3,
    outlineColor: '#070a10',
  },
  copy: {
    starting_soon: ['Starting soon', 'The night shift begins.'],
    brb: ['Back shortly', 'Perched and waiting.'],
    ending: ['Night is over', 'Thanks for watching.'],
  },
  media: {
    loop: nightRavenMedia.loop,
    scenes: nightRavenMedia.scenes,
    alert: nightRavenMedia.alert,
  },
  shade: { starting_soon: 0.25, brb: 0.45, ending: 0.6, just_chatting: 0.55 },
  layout: {
    start: 'T 8 1 17 3;t 8 4 17 4;R 9 5 16 6;S 6 8 27 8',
    brb: 'T 8 2 17 4;t 8 5 17 5;S 6 8 27 8',
    end: 'T 8 2 17 4;t 8 5 17 5;S 6 8 27 8',
    chat: 'G 19 0 31 8;C 1 1 17 5;H 1 6 17 8;S 19 8 31 8',
    game: 'B 0 8 31 8;E 8 0 17 0;R 0 0 7 0;S 10 8 25 8;C 0 5 8 8',
    alert: 'A 7 5 24 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('rise', 'slide_left', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 800,
    uppercase: true,
    letterSpacing: 0.05,
    shadow: 'glow',
    plate: '#000000',
    mediaSize: 250,
    css: ALERT_CSS,
    sound: 'feather',
    followTitle: '{name} landed',
    followBody: 'The raven nods.',
  },
}
