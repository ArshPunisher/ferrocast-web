import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { pixelPierMedia } from '../media/pixel-pier'
import type { FlowPackSpec } from '../types'

/** Pixel Pier: Retro 8-bit arcade. */
export const PIXEL_PIER: FlowPackSpec = {
  id: 'pixel-pier',
  name: 'Pixel Pier',
  description:
    'Retro 8-bit arcade overlay: a chunky pixel-art jellybean rocket with a round window, two stubby wings, flickering 3-fr. Moving scenes and alerts.',
  tags: { style: 'retro', motion: 'bouncy' },
  palette: {
    bg: '#1d2b53',
    text: '#fff1e8',
    muted: '#e4d9d6',
    accent: '#ff004d',
    accent2: '#ffec27',
    panel: '#1d2b53e6',
  },
  fonts: { display: 'Press Start 2P', body: 'Silkscreen' },
  title: {
    textAnim: 'pop',
    weight: 700,
    wide: 1.6,
    letterSpacing: 0.04,
    uppercase: true,
    shadow: 'hard',
  },
  copy: {
    starting_soon: ['Insert coin', 'Player one ready?'],
    brb: ['Pause', 'Back in a blink.'],
    ending: ['Game over', 'Thanks for playing.'],
  },
  media: {
    loop: pixelPierMedia.loop,
    scenes: pixelPierMedia.scenes,
    alert: pixelPierMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 2 0 29 2;t 11 4 27 5;R 11 7 20 7;S 22 8 31 8',
    brb: 'T 4 1 27 3',
    end: 'T 2 0 29 2;t 11 4 27 5',
    chat: 'G 0 0 31 0;H 0 1 7 8;C 9 1 22 6',
    game: 'B 0 0 24 0;G 3 1 31 8;C 25 0 31 4;E 0 1 2 6',
    alert: 'A 3 3 28 5',
  },
  camVariant: 'hud',
  timerColor: '#ffec27',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('bounce', 'fall', 'type', 600, 420, 220),
    fontSize: 30,
    weight: 700,
    uppercase: true,
    letterSpacing: 0.04,
    shadow: 'hard',
    plate: '#1d2b53',
    mediaSize: 240,
    sound: 'coin',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} joined the game',
    followBody: 'Player two ready.',
  },
}
