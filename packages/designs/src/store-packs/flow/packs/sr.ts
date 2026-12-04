import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { spraycanRowMedia } from '../media/spraycan-row'
import type { FlowPackSpec } from '../types'

/** Spraycan Row: Street graffiti. */
export const SPRAYCAN_ROW: FlowPackSpec = {
  id: 'spraycan-row',
  name: 'Spraycan Row',
  description:
    'Street graffiti overlay: CAN-KING, a fat spray can with arms, a toothy grin, a crown made of drips, magenta paint l. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#1d1f23',
    text: '#ffffff',
    muted: '#e4e4e5',
    accent: '#ffd400',
    accent2: '#ff2d87',
    panel: '#1d1f23e6',
  },
  fonts: { display: 'Rubik Spray Paint', body: 'Sedgwick Ave Display' },
  title: {
    textAnim: 'wiggle',
    weight: 700,
    letterSpacing: 0.02,
    uppercase: false,
    shadow: 'hard',
    outline: 4,
    outlineColor: '#1d1f23',
  },
  copy: {
    starting_soon: ['Going live soon', 'Fresh paint drying.'],
    brb: ['Back in a sec', 'Cap on, paint wet.'],
    ending: ['That is a wrap', 'Thanks for the love.'],
  },
  media: {
    loop: spraycanRowMedia.loop,
    scenes: spraycanRowMedia.scenes,
    alert: spraycanRowMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 1 4 22 7;t 2 8 19 8;S 22 8 31 8',
    brb: 'T 1 4 22 7;t 2 8 19 8',
    end: 'T 1 4 22 7;t 2 8 19 8',
    chat: 'G 0 2 5 8;H 0 0 31 1;C 6 2 25 8',
    game: 'G 2 1 29 7;C 24 6 31 8;E 0 0 3 3;S 4 8 20 8',
    alert: 'A 2 6 29 8',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('wipe', 'slide_left', 'pop_wave', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.02,
    shadow: 'hard',
    plate: '#1d1f23',
    mediaSize: 240,
    sound: 'boing',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} tagged along',
    followBody: 'Fresh paint.',
  },
}
