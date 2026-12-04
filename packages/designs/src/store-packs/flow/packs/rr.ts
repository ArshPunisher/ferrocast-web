import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { redlineRunMedia } from '../media/redline-run'
import type { FlowPackSpec } from '../types'

/** Redline Run: Racing / speed. */
export const REDLINE_RUN: FlowPackSpec = {
  id: 'redline-run',
  name: 'Redline Run',
  description:
    'Speed overlay: REDLINE WHEEL, an alloy racing wheel with a flame-lit tire edge, a round speed gauge behin. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#17181c',
    text: '#ffffff',
    muted: '#e3e3e4',
    accent: '#ffd60a',
    accent2: '#e10600',
    panel: '#17181ce6',
  },
  fonts: { display: 'Racing Sans One', body: 'Saira Condensed' },
  title: {
    textAnim: 'stretch',
    weight: 700,
    letterSpacing: 0.03,
    uppercase: true,
    shadow: 'hard',
    outline: 3,
    outlineColor: '#17181c',
  },
  copy: {
    starting_soon: ['Race starts soon', 'Engines warming.'],
    brb: ['Pit stop', 'Back on track soon.'],
    ending: ['Checkered flag', 'Thanks for watching.'],
  },
  media: {
    loop: redlineRunMedia.loop,
    scenes: redlineRunMedia.scenes,
    alert: redlineRunMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 1 3 17 5;t 1 6 12 6;R 1 0 14 1;S 1 8 16 8',
    brb: 'T 1 3 11 4;t 1 5 11 5',
    end: 'T 1 0 20 1;t 1 2 20 2',
    chat: 'G 21 0 31 6;H 0 7 31 8;C 0 0 20 6',
    game: 'G 0 0 31 8;C 22 0 31 4;E 13 6 18 8;R 0 6 8 8',
    alert: 'A 0 7 24 8',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('slide_left', 'shatter', 'stretch', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: true,
    letterSpacing: 0.03,
    shadow: 'hard',
    plate: '#17181c',
    mediaSize: 240,
    sound: 'whoosh',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} hit the track',
    followBody: 'Full throttle.',
  },
}
