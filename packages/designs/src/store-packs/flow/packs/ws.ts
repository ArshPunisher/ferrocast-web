import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { windowSeatMedia } from '../media/window-seat'
import type { FlowPackSpec } from '../types'

/** Window Seat: Lo-fi cozy. */
export const WINDOW_SEAT: FlowPackSpec = {
  id: 'window-seat',
  name: 'Window Seat',
  description:
    'Lo-fi cozy overlay: SILL CAT, an orange tabby curled on a wooden windowsill, a fern pot and a steaming mug bes. Moving scenes and alerts.',
  tags: { style: 'cozy', motion: 'smooth' },
  palette: {
    bg: '#3b2f4a',
    text: '#f6e7cb',
    muted: '#e0d1bc',
    accent: '#f2a65a',
    accent2: '#7fa37a',
    panel: '#3b2f4ae6',
  },
  fonts: { display: 'Caveat', body: 'Quicksand' },
  title: {
    textAnim: 'type',
    weight: 700,
    letterSpacing: 0.02,
    uppercase: false,
    shadow: 'soft',
    outline: 3,
    outlineColor: '#3b2f4a',
  },
  copy: {
    starting_soon: ['Settling in', 'Tea is brewing.'],
    brb: ['Be right back', 'Stay cozy.'],
    ending: ['Good night', 'Thanks for staying.'],
  },
  media: {
    loop: windowSeatMedia.loop,
    scenes: windowSeatMedia.scenes,
    alert: windowSeatMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 6 1 21 3;t 6 4 21 4;S 6 8 17 8',
    brb: 'T 3 2 15 4;t 3 5 15 5',
    end: 'T 6 1 21 3;t 6 4 21 4',
    chat: 'G 0 7 20 8;H 2 1 19 6;C 21 2 30 8',
    game: 'G 0 0 24 8;C 0 5 5 8;E 26 6 31 8',
    alert: 'A 2 0 14 4',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('rise', 'sink', 'type', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.02,
    shadow: 'soft',
    plate: '#3b2f4a',
    mediaSize: 240,
    sound: 'kalimba',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} pulled up a seat',
    followBody: 'Tea for two.',
  },
}
