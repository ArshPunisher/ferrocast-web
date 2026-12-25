import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { sunsetPlazaMedia } from '../media/sunset-plaza'
import type { FlowPackSpec } from '../types'

/** Sunset Plaza: Vaporwave. */
export const SUNSET_PLAZA: FlowPackSpec = {
  id: 'sunset-plaza',
  version: '1.0.1',
  name: 'Sunset Plaza',
  description:
    'A chrome dolphin leaping over a vaporwave sunset, palms and a pink and cyan grid. Moving scenes and alerts.',
  tags: { style: 'retro', motion: 'smooth' },
  palette: {
    bg: '#2b1055',
    text: '#ffffff',
    muted: '#e6e2eb',
    accent: '#ff71ce',
    accent2: '#01cdfe',
    panel: '#2b1055e6',
  },
  fonts: { display: 'Monoton', body: 'Krona One' },
  title: {
    effect: 'neon',
    color2: '#01cdfe',
    textAnim: 'neon',
    weight: 700,
    wide: 1.3,
    letterSpacing: 0.03,
    uppercase: true,
    shadow: 'glow',
  },
  copy: {
    starting_soon: ['Starting soon', 'Sunset loading.'],
    brb: ['Be right back', 'Floating a minute.'],
    ending: ['Fade out', 'Thanks for watching.'],
  },
  media: {
    loop: sunsetPlazaMedia.loop,
    scenes: sunsetPlazaMedia.scenes,
    alert: sunsetPlazaMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 3 5 28 6;t 8 7 23 7',
    brb: 'T 12 7 30 7',
    end: 'T 2 2 20 4;t 2 5 20 5',
    chat: 'G 0 4 31 8;H 1 0 14 3;C 16 0 31 3',
    game: 'B 0 8 31 8;G 5 2 26 7;C 27 1 31 5;E 0 0 5 1',
    alert: 'A 14 5 31 8',
  },
  camVariant: 'hud',
  titlePlate: true,
  alert: {
    frame: 'plate',
    layout: 'left',
    anim: motion('portal', 'iris', 'neon', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: true,
    letterSpacing: 0.03,
    shadow: 'glow',
    plate: '#2b1055',
    mediaSize: 240,
    sound: 'bloom',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} cruised in',
    followBody: 'Glitter and chrome.',
  },
}
