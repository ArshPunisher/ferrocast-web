import { motion } from '../../kit'
import { SEE_THROUGH_ALERT_CSS, alertOnlyPack, type FlowAlertPack } from './build'
import { cinderMedia } from './media/cinder'
import type { FlowAlertOnlySpec } from './types'

/**
 * Cinder: the default Ferrocast mascot alert (PACKS-15 option 1). A palm-sized ember with a flame
 * tuft: it hops in, double-jumps, throws its arms up in a burst of sparks and waves. The clip is
 * already cut out (alpha), so the alert card shows it with nothing round it.
 */
export const CINDER: FlowAlertOnlySpec = {
  id: 'cinder',
  name: 'Cinder',
  description:
    'The Ferrocast ember mascot: it hops in, double-jumps and bursts into sparks when someone follows.',
  tags: { style: 'playful', motion: 'bouncy' },
  palette: {
    bg: '#0d0e11',
    text: '#ffffff',
    muted: '#cfd3da',
    accent: '#ffa424',
    accent2: '#33d4ff',
    panel: '#0d0e11e6',
  },
  fonts: { display: 'Bricolage Grotesque', body: 'Bricolage Grotesque' },
  media: { alert: cinderMedia.alert },
  alert: {
    frame: 'plate',
    layout: 'left',
    anim: motion('bounce', 'shrink', 'cascade', 650, 420, 260),
    fontSize: 44,
    weight: 800,
    letterSpacing: 0.01,
    shadow: 'soft',
    plate: '#0d0e11',
    mediaSize: 260,
    sound: 'sparkle',
    css: SEE_THROUGH_ALERT_CSS,
    followTitle: '{name} just followed!',
    followBody: '',
  },
}

/** An alert-only store pack: one design (the alert) and the clip it plays. */
export const cinderPack = alertOnlyPack(CINDER, ['alerts', 'mascot', 'default'])

export type CinderPack = FlowAlertPack
