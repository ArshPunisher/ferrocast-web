import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { phoenixRiseMedia } from '../media/phoenix-rise'
import type { FlowPackSpec } from '../types'

/** Phoenix Rise: a flaming phoenix over a canyon at sunset, in gold and ember. */
export const PHOENIX_RISE: FlowPackSpec = {
  id: 'phoenix-rise',
  version: '1.0.1',
  name: 'Phoenix Rise',
  description:
    'A flaming phoenix across the top over a canyon sunset, in gold and ember. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#0c0a09',
    text: '#fff3dc',
    muted: '#f0d9a8',
    accent: '#ffb21f',
    accent2: '#ff6a1a',
    panel: '#0c0a09e6',
  },
  fonts: { display: 'Playfair Display', body: 'Hanken Grotesk' },
  title: {
    effect: 'gradient',
    color2: '#ff6a1a',
    textAnim: 'cascade',
    weight: 800,
    letterSpacing: 0.04,
    shadow: 'glow',
    outline: 3,
    outlineColor: '#0c0a09',
  },
  copy: {
    starting_soon: ['Rising soon', 'The fire is catching.'],
    brb: ['Back in a flash', 'Embers still glowing.'],
    ending: ['Until next time', 'Thanks for watching.'],
  },
  media: {
    loop: phoenixRiseMedia.loop,
    scenes: phoenixRiseMedia.scenes,
    alert: phoenixRiseMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 8 6 27 6;t 8 7 27 7;R 11 4 20 5;S 8 8 27 8',
    brb: 'T 8 5 27 6;t 8 7 27 7;S 8 8 27 8',
    end: 'T 8 5 27 6;t 8 7 27 7;S 8 8 27 8',
    chat: 'G 0 0 31 2;C 1 3 17 8;H 19 3 31 8;S 6 2 25 2',
    game: 'B 0 8 31 8;E 0 0 7 0;R 24 0 31 0;S 8 8 21 8;C 22 5 31 8',
    alert: 'A 7 5 24 7',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('rise', 'lift', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 800,
    uppercase: true,
    letterSpacing: 0.04,
    shadow: 'glow',
    plate: '#000000',
    mediaSize: 250,
    css: SEE_THROUGH_ALERT_CSS,
    sound: 'bloom',
    followTitle: '{name} rose',
    followBody: 'Fire catches.',
  },
}
