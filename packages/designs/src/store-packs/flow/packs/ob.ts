import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { oniBladeMedia } from '../media/oni-blade'
import type { FlowPackSpec } from '../types'

/** Oni Blade: an oni mask in toxic green and violet over storm-lit temple ruins. */
export const ONI_BLADE: FlowPackSpec = {
  id: 'oni-blade',
  version: '1.0.1',
  name: 'Oni Blade',
  description:
    'An oni mask in toxic green and violet over storm-lit temple ruins. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#08080f',
    text: '#f2fff0',
    muted: '#b9e0b0',
    accent: '#8dff2e',
    accent2: '#b46bff',
    panel: '#08080fe6',
  },
  fonts: { display: 'Bebas Neue', body: 'Space Grotesk' },
  title: {
    effect: 'gradient',
    color2: '#b46bff',
    textAnim: 'cascade',
    weight: 400,
    letterSpacing: 0.08,
    shadow: 'glow',
    outline: 3,
    outlineColor: '#08080f',
  },
  copy: {
    starting_soon: ['Starting soon', 'The gate opens.'],
    brb: ['Back soon', 'The mask rests.'],
    ending: ['Gate closed', 'Thanks for watching.'],
  },
  media: {
    loop: oniBladeMedia.loop,
    scenes: oniBladeMedia.scenes,
    alert: oniBladeMedia.alert,
  },
  shade: { starting_soon: 0.25, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 9 1 29 2;t 9 3 29 3;R 13 4 25 5;S 14 8 30 8',
    brb: 'T 9 1 29 2;t 9 3 29 3;S 14 8 30 8',
    end: 'T 9 1 29 2;t 9 3 29 3;S 14 8 30 8',
    chat: 'H 0 0 8 4;G 0 5 8 8;C 10 1 31 7;S 10 8 31 8',
    game: 'B 0 8 31 8;E 0 0 7 0;R 24 0 31 0;S 10 8 23 8;C 0 5 8 8',
    alert: 'A 7 5 24 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('zoom', 'sink', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 400,
    uppercase: true,
    letterSpacing: 0.08,
    shadow: 'glow',
    plate: '#000000',
    mediaSize: 250,
    css: SEE_THROUGH_ALERT_CSS,
    sound: 'glint',
    followTitle: '{name} entered the gate',
    followBody: 'The oni grins.',
  },
}
