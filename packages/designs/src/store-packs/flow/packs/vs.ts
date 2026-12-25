import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { viperSightMedia } from '../media/viper-sight'
import type { FlowPackSpec } from '../types'

/** Viper Sight: a coiled viper in a crosshair over a dusty desert compound. */
export const VIPER_SIGHT: FlowPackSpec = {
  id: 'viper-sight',
  version: '1.0.1',
  name: 'Viper Sight',
  description:
    'A coiled viper in an orange crosshair over a dusty desert compound. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#121010',
    text: '#f6ead4',
    muted: '#dcc9a6',
    accent: '#ff8a1f',
    accent2: '#ffc266',
    panel: '#121010e6',
  },
  fonts: { display: 'Teko', body: 'Oswald' },
  title: {
    effect: 'gradient',
    color2: '#ffc266',
    textAnim: 'cascade',
    weight: 600,
    letterSpacing: 0.05,
    shadow: 'hard',
  },
  copy: {
    starting_soon: ['Stream starting', 'Lock in. Almost live.'],
    brb: ['Be right back', 'Holding position.'],
    ending: ['Stream over', 'Thanks for watching.'],
  },
  media: {
    loop: viperSightMedia.loop,
    scenes: viperSightMedia.scenes,
    alert: viperSightMedia.alert,
  },
  shade: { starting_soon: 0.3, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 6 6 25 6;t 6 7 25 7;R 22 5 29 6;S 6 8 25 8',
    brb: 'T 6 6 25 6;t 6 7 25 7;S 6 8 25 8',
    end: 'T 6 6 25 6;t 6 7 25 7;S 6 8 25 8',
    chat: 'G 0 0 10 8;H 12 0 31 2;C 12 3 30 7;S 12 8 31 8',
    game: 'B 0 8 31 8;E 0 0 7 0;R 24 0 31 0;S 8 8 21 8;C 22 4 31 8',
    alert: 'A 7 5 24 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('pop', 'slide_right', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 600,
    uppercase: true,
    letterSpacing: 0.05,
    shadow: 'hard',
    plate: '#000000',
    mediaSize: 250,
    css: SEE_THROUGH_ALERT_CSS,
    sound: 'tally',
    followTitle: '{name} locked on',
    followBody: 'Target acquired.',
  },
}
