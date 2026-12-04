import { motion } from '../../kit'
import { SEE_THROUGH_ALERT_CSS, alertOnlyPack } from './build'
import { ferriMedia } from './media/ferri'
import type { FlowAlertOnlySpec } from './types'

/** Ferri: a round riveted iron boiler-bot with a smoke stack. Steam puffs, the seam opens to an ember smile and its arms go up. Alert only, already cut out (alpha). */
export const FERRI: FlowAlertOnlySpec = {
  id: 'ferri',
  name: 'Ferri',
  description:
    'An iron boiler-bot mascot that steams up and grins like a furnace when someone follows.',
  tags: { style: 'bold', motion: 'bouncy' },
  palette: {
    bg: '#12100f',
    text: '#ffffff',
    muted: '#cfc8c2',
    accent: '#ffa43a',
    accent2: '#4fd8ff',
    panel: '#12100fe6',
  },
  fonts: { display: 'Chakra Petch', body: 'Chakra Petch' },
  media: { alert: ferriMedia.alert },
  alert: {
    frame: 'plate',
    layout: 'left',
    anim: motion('pop', 'sink', 'cascade', 560, 400, 220),
    fontSize: 44,
    weight: 700,
    letterSpacing: 0.01,
    shadow: 'soft',
    plate: '#12100f',
    mediaSize: 260,
    sound: 'ember',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} fired up!',
    followBody: '',
  },
}

export const ferriPack = alertOnlyPack(FERRI, ['alerts', 'mascot'])
