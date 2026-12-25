import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { chromeAlleyMedia } from '../media/chrome-alley'
import type { FlowPackSpec } from '../types'

/** Chrome Alley: Cyberpunk. */
export const CHROME_ALLEY: FlowPackSpec = {
  id: 'chrome-alley',
  name: 'Chrome Alley',
  description:
    'A chrome robot-cat drone with laser whiskers over a rainy neon alley, in magenta and cyan. Moving scenes and alerts.',
  tags: { style: 'tech', motion: 'lively' },
  palette: {
    bg: '#07060e',
    text: '#f4fbff',
    muted: '#d8dee2',
    accent: '#ff2bd6',
    accent2: '#19f0ff',
    panel: '#07060ee6',
  },
  fonts: { display: 'Orbitron', body: 'Rajdhani' },
  title: {
    effect: 'neon',
    color2: '#19f0ff',
    textAnim: 'rgb',
    weight: 700,
    wide: 1.3,
    letterSpacing: 0.06,
    uppercase: true,
    shadow: 'glow',
  },
  copy: {
    starting_soon: ['System booting', 'Stand by, runner.'],
    brb: ['Signal lost', 'Reconnecting...'],
    ending: ['Jacked out', 'Thanks for the ride.'],
  },
  media: {
    loop: chromeAlleyMedia.loop,
    scenes: chromeAlleyMedia.scenes,
    alert: chromeAlleyMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 11 2 29 4;t 11 5 29 5;S 0 8 11 8',
    brb: 'T 11 3 29 4;t 11 5 29 5',
    end: 'T 11 3 29 4;t 11 5 29 5',
    chat: 'G 0 5 13 8;H 14 0 31 8;C 0 0 12 4;S 0 8 12 8',
    game: 'G 5 0 31 8;C 22 5 31 8;E 0 0 5 8',
    alert: 'A 10 0 31 2',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'left',
    anim: motion('bolt', 'tv_off', 'rgb', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: true,
    letterSpacing: 0.06,
    shadow: 'glow',
    plate: '#07060e',
    keepPlate: true,
    mediaSize: 240,
    sound: 'cascade',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} jacked in',
    followBody: 'Welcome to the alley.',
  },
}
