import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { stillPondMedia } from '../media/still-pond'
import type { FlowPackSpec } from '../types'

/** Still Pond: Nature / zen. */
export const STILL_POND: FlowPackSpec = {
  id: 'still-pond',
  version: '1.0.1',
  name: 'Still Pond',
  description:
    'Five balanced stones and a single red maple leaf in a misty ink-wash pond, in soft green and grey. Moving scenes and alerts.',
  tags: { style: 'minimal', motion: 'still' },
  palette: {
    bg: '#dde5d6',
    text: '#1f2a24',
    muted: '#364039',
    accent: '#d9482b',
    accent2: '#5b7b5a',
    panel: '#dde5d6e6',
  },
  fonts: { display: 'Shippori Mincho', body: 'Zen Kurenaido' },
  title: {
    textAnim: 'wave',
    weight: 700,
    letterSpacing: 0.04,
    uppercase: false,
    shadow: 'soft',
    outline: 2,
    outlineColor: '#dde5d6',
  },
  copy: {
    starting_soon: ['Starting soon', 'Breathe in.'],
    brb: ['A short pause', 'Breathe out.'],
    ending: ['Until next time', 'Thank you.'],
  },
  media: {
    loop: stillPondMedia.loop,
    scenes: stillPondMedia.scenes,
    alert: stillPondMedia.alert,
  },
  shade: { starting_soon: 0.1, brb: 0.35, ending: 0.5, just_chatting: 0.4 },
  layout: {
    start: 'T 1 1 17 3;t 1 4 17 4;S 1 8 12 8',
    brb: 'T 2 1 15 2;t 2 3 15 3',
    end: 'T 1 1 17 3;t 1 4 17 4',
    chat: 'G 0 0 7 8;H 24 0 31 3;C 8 2 22 8',
    game: 'G 0 0 31 8;C 1 5 6 8;E 26 0 31 1',
    alert: 'A 8 6 23 8',
  },
  camVariant: 'hud',
  chatDark: true,
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('fade', 'wipe', 'wave', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.04,
    shadow: 'soft',
    plate: '#dde5d6',
    mediaSize: 240,
    sound: 'droplet',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} found the pond',
    followBody: 'Ripples spread.',
  },
}
