import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { kitsuneDawnMedia } from '../media/kitsune-dawn'
import type { FlowPackSpec } from '../types'

/** Kitsune Dawn: Anime. */
export const KITSUNE_DAWN: FlowPackSpec = {
  id: 'kitsune-dawn',
  version: '1.0.1',
  name: 'Kitsune Dawn',
  description:
    'A paper-lantern fox with nine petal tails under falling cherry blossoms at dawn. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#1b1a4b',
    text: '#fff4e0',
    muted: '#e4dace',
    accent: '#ff9ec4',
    accent2: '#ffd36b',
    panel: '#1b1a4be6',
  },
  fonts: { display: 'Dela Gothic One', body: 'Zen Maru Gothic' },
  title: {
    effect: 'gradient',
    color2: '#ffd36b',
    textAnim: 'stretch',
    weight: 700,
    wide: 1.1,
    letterSpacing: 0.02,
    uppercase: false,
    shadow: 'soft',
    outline: 3,
    outlineColor: '#1b1a4b',
  },
  copy: {
    starting_soon: ['Dawn is near', 'Petals are falling.'],
    brb: ['Back soon', 'The fox waits.'],
    ending: ['Until sunrise', 'Thanks for watching.'],
  },
  media: {
    loop: kitsuneDawnMedia.loop,
    scenes: kitsuneDawnMedia.scenes,
    alert: kitsuneDawnMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 15 1 30 4;t 1 8 14 8;S 17 8 26 8',
    brb: 'T 15 1 30 4;t 1 8 14 8',
    end: 'T 15 1 30 4;t 1 8 14 8',
    chat: 'G 0 0 6 8;H 7 6 31 7;C 7 0 31 5;S 7 8 31 8',
    game: 'B 0 0 31 0;B 5 8 31 8;G 0 1 31 7;C 24 1 31 3;E 0 5 5 8',
    alert: 'A 0 4 20 6',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('dash', 'zip', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.02,
    shadow: 'soft',
    plate: '#1b1a4b',
    mediaSize: 240,
    sound: 'sparkle',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} joined the dawn',
    followBody: 'The fox bows.',
  },
}
