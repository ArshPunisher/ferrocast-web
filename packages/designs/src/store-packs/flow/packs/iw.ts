import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { ironWolfMedia } from '../media/iron-wolf'
import type { FlowPackSpec } from '../types'

/** Iron Wolf: an armoured wolf head in steel blue and red over a snowy hangar yard. */
export const IRON_WOLF: FlowPackSpec = {
  id: 'iron-wolf',
  version: '1.0.1',
  name: 'Iron Wolf',
  description:
    'An armoured wolf in steel blue and red over a snowy hangar yard with searchlights. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#0a0f18',
    text: '#eef4ff',
    muted: '#b5c7e6',
    accent: '#7fb2ff',
    accent2: '#ff5252',
    panel: '#0a0f18e6',
  },
  fonts: { display: 'Russo One', body: 'Oswald' },
  title: {
    effect: 'gradient',
    color2: '#ff5252',
    textAnim: 'cascade',
    weight: 400,
    letterSpacing: 0.05,
    shadow: 'hard',
    outline: 3,
    outlineColor: '#0a0f18',
  },
  copy: {
    starting_soon: ['Starting soon', 'Gear up.'],
    brb: ['Back soon', 'Regrouping.'],
    ending: ['Mission over', 'Thanks for watching.'],
  },
  media: {
    loop: ironWolfMedia.loop,
    scenes: ironWolfMedia.scenes,
    alert: ironWolfMedia.alert,
  },
  shade: { starting_soon: 0.3, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 1 5 15 6;t 1 7 15 7;R 4 3 12 4;S 1 8 14 8',
    brb: 'T 1 4 15 5;t 1 6 15 6;S 1 8 14 8',
    end: 'T 1 4 15 5;t 1 6 15 6;S 1 8 14 8',
    chat: 'G 19 0 31 8;H 1 0 17 2;C 1 3 17 7;S 1 8 17 8',
    game: 'B 0 8 31 8;E 0 0 7 0;R 24 0 31 0;S 10 8 25 8;C 0 4 8 8',
    alert: 'A 7 5 24 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('drop', 'slide_left', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 400,
    uppercase: true,
    letterSpacing: 0.05,
    shadow: 'hard',
    plate: '#000000',
    mediaSize: 250,
    css: SEE_THROUGH_ALERT_CSS,
    sound: 'halo',
    followTitle: '{name} joined the pack',
    followBody: 'The wolf howls.',
  },
}
