import { motion } from '../../../kit'
import { SEE_THROUGH_ALERT_CSS } from '../build'
import { emberholdMedia } from '../media/emberhold'
import type { FlowPackSpec } from '../types'

/** Emberhold: Fantasy RPG. */
export const EMBERHOLD: FlowPackSpec = {
  id: 'emberhold',
  name: 'Emberhold',
  description:
    'Fantasy rpg overlay: THE EMBER EGG, a dragon egg with ember-lit cracks, in a carved stone niche, a few gold coi. Moving scenes and alerts.',
  tags: { style: 'bold', motion: 'smooth' },
  palette: {
    bg: '#14271d',
    text: '#e9d8a6',
    muted: '#cfc396',
    accent: '#c9a227',
    accent2: '#d9480f',
    panel: '#14271de6',
  },
  fonts: { display: 'Cinzel Decorative', body: 'MedievalSharp' },
  title: {
    effect: 'gradient',
    color2: '#d9480f',
    textAnim: 'spin',
    weight: 700,
    letterSpacing: 0.03,
    uppercase: false,
    shadow: 'glow',
    outline: 3,
    outlineColor: '#14271d',
  },
  copy: {
    starting_soon: ['Quest begins soon', 'Gather your party.'],
    brb: ['Resting at camp', 'Back by the fire.'],
    ending: ['Quest complete', 'Until next tale.'],
  },
  media: {
    loop: emberholdMedia.loop,
    scenes: emberholdMedia.scenes,
    alert: emberholdMedia.alert,
  },
  shade: { starting_soon: 0.2, brb: 0.45, ending: 0.6, just_chatting: 0.5 },
  layout: {
    start: 'T 1 1 11 7;t 8 7 13 8',
    brb: 'T 1 3 12 5;t 1 6 12 6',
    end: 'T 1 1 11 7;t 8 7 13 8',
    chat: 'G 0 0 22 2;H 23 0 31 5;C 0 3 21 8;S 0 0 21 2',
    game: 'B 27 4 31 4;G 0 0 26 8;C 27 0 31 3;E 27 5 31 8',
    alert: 'A 4 1 27 5',
  },
  camVariant: 'hud',
  alert: {
    frame: 'plate',
    layout: 'above',
    anim: motion('pour', 'fold', 'cascade', 600, 420, 220),
    fontSize: 40,
    weight: 700,
    uppercase: false,
    letterSpacing: 0.03,
    shadow: 'glow',
    plate: '#14271d',
    mediaSize: 240,
    sound: 'hearth',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} joined the quest',
    followBody: 'The egg stirs.',
  },
}
