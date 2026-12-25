import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { mochiMeadowMedia } from '../media/mochi-meadow'
import type { FlowPackSpec } from '../types'

/** Mochi Meadow: Cute / kawaii. */
export const MOCHI_MEADOW: FlowPackSpec = {
  id: 'mochi-meadow',
  name: 'Mochi Meadow',
  description:
    'A round white mochi creature with a leaf hat, floating over a soft pastel meadow. Moving scenes and alerts.',
  tags: { style: 'playful', motion: 'bouncy' },
  palette: {
    bg: '#ffe3f1',
    text: '#6b3f4f',
    muted: '#7d5362',
    accent: '#d6336c',
    accent2: '#9be8c9',
    panel: '#ffe3f1e6',
  },
  fonts: { display: 'Fredoka', body: 'Baloo 2' },
  title: {
    textAnim: 'pop_wave',
    weight: 700,
    letterSpacing: 0.01,
    uppercase: false,
    shadow: 'soft',
    outline: 3,
    outlineColor: '#ffe3f1',
  },
  copy: {
    starting_soon: ['Starting soon', 'Puff is waking up.'],
    brb: ['Back in a hop', 'Napping for a bit.'],
    ending: ['See you soon', 'Thanks for hanging out.'],
  },
  media: {
    loop: mochiMeadowMedia.loop,
    scenes: mochiMeadowMedia.scenes,
    alert: mochiMeadowMedia.alert,
  },
  shade: { starting_soon: 0.1, brb: 0.35, ending: 0.5, just_chatting: 0.4 },
  layout: {
    start: 'T 6 0 25 2;t 10 3 21 3;S 1 8 7 8',
    brb: 'T 18 1 29 3;t 20 4 29 4',
    end: 'T 6 0 25 2;t 10 3 21 3;S 1 8 7 8',
    chat: 'G 0 0 31 2;H 22 3 30 8;C 1 3 20 7;S 1 8 20 8',
    game: 'G 0 0 31 6;C 24 5 31 8;E 1 6 6 8;S 7 7 20 8',
    alert: 'A 3 0 28 2',
  },
  camVariant: 'hud',
  chatDark: true,
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('confetti_pop', 'shrink', 'pop_wave', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.01,
    shadow: 'soft',
    plate: '#ffe3f1',
    keepPlate: true,
    mediaSize: 240,
    sound: 'wink',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} hopped in',
    followBody: 'Puff is so happy!',
  },
}
