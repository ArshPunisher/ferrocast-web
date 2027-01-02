// WebKit (the Mac app's window) and Chrome start an audio context only inside the user's
// gesture. The preview's contexts were woken by a few buttons only, so a context made by the
// stage playing on its own (or a hover preview) stayed "suspended" and the sound was lost,
// the owner's "I picked Cascade and heard nothing" (6 Dec). This wakes all of them on the
// first click, key press or tap anywhere on the page.

import { unlockAlertAudio } from '../widgets/alerts'
import { unlockImpactAudio } from './impact-sound'
import { unlockScreenAudio } from './screen-sounds'
import { unlockAudio } from './sounds'

const EVENTS = ['pointerdown', 'keydown', 'touchend'] as const

/** Wakes every audio context on a gesture. Returns the function that stops listening. */
export function installAudioUnlock(target: Document = document): () => void {
  const wake = () => {
    unlockAudio()
    unlockAlertAudio()
    unlockImpactAudio()
    unlockScreenAudio()
  }
  // Capture: a control that stops the event still counts as the user's gesture.
  for (const e of EVENTS) target.addEventListener(e, wake, { capture: true, passive: true })
  return () => {
    for (const e of EVENTS) target.removeEventListener(e, wake, { capture: true })
  }
}
