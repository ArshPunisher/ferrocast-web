import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { hollowHourMedia } from '../media/hollow-hour'
import type { FlowPackSpec } from '../types'

/** Hollow Hour: Thrill / horror. */
export const HOLLOW_HOUR: FlowPackSpec = {
  id: 'hollow-hour',
  name: 'Hollow Hour',
  description:
    'Horror overlay: THE WATCHER, a cracked bone-white moon with one vertical iris-like crater, black dead bran. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#08080b',
    text: '#e9e0c9',
    muted: '#cec6b2',
    accent: '#c2202e',
    accent2: '#7fa66b',
    panel: '#08080be6',
  },
  fonts: { display: 'Creepster', body: 'Cinzel' },
  title: {
    textAnim: 'decode',
    weight: 700,
    letterSpacing: 0.06,
    uppercase: true,
    shadow: 'glow',
    outline: 3,
    outlineColor: '#08080b',
  },
  copy: {
    starting_soon: ['Opening soon', 'The hour is near.'],
    brb: ['Gone dark', 'Do not follow the light.'],
    ending: ['Lights out', 'Thanks for staying.'],
  },
  media: {
    loop: hollowHourMedia.loop,
    scenes: hollowHourMedia.scenes,
    alert: hollowHourMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 1 5 20 7;t 1 8 14 8;S 20 8 30 8',
    brb: 'T 1 5 20 7;t 1 8 14 8',
    end: 'T 3 3 20 5;t 3 6 20 6',
    chat: 'G 25 0 31 8;H 0 1 5 8;C 7 1 24 6;S 7 8 24 8',
    game: 'B 9 6 11 8;B 20 6 31 8;G 0 0 31 5;C 0 6 8 8;E 12 6 19 8;S 24 7 31 8',
    alert: 'A 6 0 25 1',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('glitch', 'dissolve', 'decode', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: true,
    letterSpacing: 0.06,
    shadow: 'glow',
    plate: '#08080b',
    mediaSize: 240,
    sound: 'ember',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} dared to follow',
    followBody: 'The hour grows darker.',
  },
}
