import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { rooklineMedia } from '../media/rookline'
import type { FlowPackSpec } from '../types'

/** Rookline: Gamer / esports. */
export const ROOKLINE: FlowPackSpec = {
  id: 'rookline',
  version: '1.0.1',
  name: 'Rookline',
  description:
    'A steel rook shield cracked by lime lightning, in a dark esports arena. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#15171c',
    text: '#f4f6f8',
    muted: '#d9dbde',
    accent: '#c6ff00',
    accent2: '#9aa7bd',
    panel: '#15171ce6',
  },
  fonts: { display: 'Teko', body: 'Russo One' },
  title: {
    effect: 'gradient',
    color2: '#9aa7bd',
    textAnim: 'cascade',
    weight: 700,
    letterSpacing: 0.04,
    uppercase: true,
    shadow: 'hard',
    outline: 3,
    outlineColor: '#15171c',
  },
  copy: {
    starting_soon: ['Match starts soon', 'Warm up. Stay locked in.'],
    brb: ['Timeout', 'Back in a moment.'],
    ending: ['GG, all', 'Thanks for watching.'],
  },
  media: {
    loop: rooklineMedia.loop,
    scenes: rooklineMedia.scenes,
    alert: rooklineMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 10 2 29 4;t 10 5 29 5;R 21 0 30 1;S 20 8 30 8',
    brb: 'T 10 3 29 4;t 10 5 29 5',
    end: 'T 10 3 29 4;t 10 5 29 5',
    chat: 'G 0 0 31 2;H 0 3 9 8;C 11 3 31 8',
    game: 'B 8 0 23 0;C 0 6 6 8;E 0 0 5 2;S 25 8 31 8',
    alert: 'A 26 0 31 3',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'left',
    anim: motion('slam', 'slide_right', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: true,
    letterSpacing: 0.04,
    shadow: 'hard',
    plate: '#15171c',
    mediaSize: 240,
    sound: 'tally',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} joined the roster',
    followBody: 'Rook slam.',
  },
}
