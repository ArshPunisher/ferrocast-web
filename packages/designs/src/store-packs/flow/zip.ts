import { motion } from '../../kit'
import { SEE_THROUGH_ALERT_CSS, alertOnlyPack } from './build'
import { zipMedia } from './media/zip'
import type { FlowAlertOnlySpec } from './types'

/** Zip: a living lightning bolt that whips a ribbon ring round itself, skids in, strikes an electric pose and gives a thumbs-up. Alert only, already cut out (alpha). */
export const ZIP: FlowAlertOnlySpec = {
  id: 'zip',
  name: 'Zip',
  description:
    'A lightning-bolt mascot that zips in with a ribbon ring and a thumbs-up when someone follows.',
  tags: { style: 'bold', motion: 'lively' },
  palette: {
    bg: '#0d0e11',
    text: '#ffffff',
    muted: '#cfd3da',
    accent: '#ffb21f',
    accent2: '#46c8ff',
    panel: '#0d0e11e6',
  },
  fonts: { display: 'Racing Sans One', body: 'Saira Condensed' },
  media: { alert: zipMedia.alert },
  alert: {
    frame: 'plate',
    layout: 'right',
    anim: motion('dash', 'zip', 'cascade', 520, 380, 200),
    fontSize: 46,
    weight: 700,
    letterSpacing: 0.01,
    shadow: 'soft',
    plate: '#0d0e11',
    mediaSize: 260,
    sound: 'lift',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} zapped in!',
    followBody: '',
  },
}

export const zipPack = alertOnlyPack(ZIP, ['alerts', 'mascot'])
